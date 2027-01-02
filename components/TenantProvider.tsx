'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AlertTriangle, Crown, Shield, ArrowRight } from 'lucide-react'
import type { TenantPublic } from '@/lib/tenant'
import { buildCompanyBanksFromBranches, type CompanyBankOption } from '@/lib/companyBanks'
import AppSidebar from './AppSidebar'

export interface AuthUserClient {
    id: number
    username: string
    fullName?: string | null
    displayName?: string
    role: string
    isSuperAdmin?: boolean
    isAdmin?: boolean
    permissions?: any
    branchId?: number | null
    activeBranchId?: number
    branch?: { id: number; name: string; code: string } | null
    tenantId?: number
}

interface TenantContextValue {
    loading: boolean
    authenticated: boolean
    user: AuthUserClient | null
    tenant: TenantPublic | null
    branches: Array<{ id: number; name: string; code: string }>
    companyBanks: CompanyBankOption[]
    refreshTenant: () => Promise<void>
    refreshCompanyBanks: () => Promise<void>
    mobileNavOpen: boolean
    setMobileNavOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const TenantContext = createContext<TenantContextValue>({
    loading: true,
    authenticated: false,
    user: null,
    tenant: null,
    branches: [],
    companyBanks: buildCompanyBanksFromBranches([]),
    refreshTenant: async () => {},
    refreshCompanyBanks: async () => {},
    mobileNavOpen: false,
    setMobileNavOpen: () => {}
})

export function useTenant() {
    return useContext(TenantContext)
}

export default function TenantProvider({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const router = useRouter()
    const [loading, setLoading] = useState(true)
    const [user, setUser] = useState<AuthUserClient | null>(null)
    const [tenant, setTenant] = useState<TenantPublic | null>(null)
    const [branches, setBranches] = useState<Array<{ id: number; name: string; code: string }>>([])
    const [companyBanks, setCompanyBanks] = useState<CompanyBankOption[]>(() => buildCompanyBanksFromBranches([]))
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
    const [mobileNavOpen, setMobileNavOpen] = useState(false)

    useEffect(() => {
        try {
            const saved = window.localStorage.getItem('nizam_sidebar_collapsed')
            if (saved === '1') setSidebarCollapsed(true)
        } catch {}
    }, [])

    const toggleSidebarCollapse = () => {
        setSidebarCollapsed(prev => {
            const next = !prev
            try {
                window.localStorage.setItem('nizam_sidebar_collapsed', next ? '1' : '0')
            } catch {}
            return next
        })
    }

    const refreshCompanyBanks = useCallback(async () => {
        try {
            const res = await fetch('/api/banks', { cache: 'no-store' })
            if (!res.ok) return
            const data = await res.json()
            if (data && Array.isArray(data.companyBanks) && data.companyBanks.length > 0) {
                setCompanyBanks(data.companyBanks)
            }
        } catch {}
    }, [])

    const refreshTenant = useCallback(async () => {
        try {
            const res = await fetch('/api/auth/me', { cache: 'no-store' })
            if (!res.ok) {
                setUser(null)
                setTenant(null)
                setBranches([])
                setCompanyBanks(buildCompanyBanksFromBranches([]))
                return
            }
            const data = await res.json()
            if (data && !data.error) {
                const brList = Array.isArray(data.branches) ? data.branches : []
                setUser(data)
                setTenant(data.tenant || null)
                setBranches(brList)
                setCompanyBanks(buildCompanyBanksFromBranches(brList))
                // Hydrate any custom tenant banks from /api/banks in background
                fetch('/api/banks', { cache: 'no-store' })
                    .then(r => (r.ok ? r.json() : null))
                    .then(bd => {
                        if (bd && Array.isArray(bd.companyBanks) && bd.companyBanks.length > 0) {
                            setCompanyBanks(bd.companyBanks)
                        }
                    })
                    .catch(() => {})
            } else {
                setUser(null)
                setTenant(null)
                setBranches([])
                setCompanyBanks(buildCompanyBanksFromBranches([]))
            }
        } catch {
            setUser(null)
            setTenant(null)
        } finally {
            setLoading(false)
        }
    }, [])

    const isPublicRoute =
        pathname === '/welcome' ||
        pathname === '/login' ||
        pathname === '/register' ||
        pathname.startsWith('/portal/') ||
        pathname.startsWith('/supplier-portal/')

    useEffect(() => {
        setMobileNavOpen(false)
        if (isPublicRoute) {
            setLoading(false)
            return
        }
        refreshTenant()
    }, [pathname, isPublicRoute, refreshTenant])

    // Apply tenant dynamic branding (page title + CSS primary accent variable)
    useEffect(() => {
        if (tenant) {
            const resolvedColor = !tenant.primaryColor || tenant.primaryColor.toLowerCase() === '#0f172a'
                ? '#1d4ed8'
                : tenant.primaryColor
            document.documentElement.style.setProperty('--brand-primary', resolvedColor)
            if (pathname !== '/welcome' && pathname !== '/register') {
                document.title = `${tenant.name} — نظام إدارة الأعمال`
            }
        } else {
            document.documentElement.style.setProperty('--brand-primary', '#1d4ed8')
            document.title = 'ميزان (Mizan ERP) — منصة إدارة المصانع والشركات متعددة الفروع'
        }
    }, [tenant, pathname])

    const authenticated = Boolean(user && tenant)
    const showAppShell = !isPublicRoute && authenticated && Boolean(user) && Boolean(tenant)

    const handleExitSupportView = async () => {
        await fetch('/api/super-admin/switch-tenant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tenantId: null })
        })
        await refreshTenant()
        router.push('/super-admin')
        router.refresh()
    }

    return (
        <TenantContext.Provider
            value={{
                loading,
                authenticated,
                user,
                tenant,
                branches,
                companyBanks,
                refreshTenant,
                refreshCompanyBanks,
                mobileNavOpen,
                setMobileNavOpen
            }}
        >
            {showAppShell && user && tenant && (
                <AppSidebar
                    user={user}
                    tenant={tenant}
                    branches={branches}
                    collapsed={sidebarCollapsed}
                    onToggleCollapse={toggleSidebarCollapse}
                    mobileOpen={mobileNavOpen}
                    onCloseMobile={() => setMobileNavOpen(false)}
                />
            )}

            <div
                className={
                    showAppShell
                        ? `${sidebarCollapsed ? 'lg:pr-[68px]' : 'lg:pr-[252px]'} print:!pr-0 transition-all duration-200 min-h-screen min-w-0 max-w-full overflow-x-hidden bg-[#f6f8fa]`
                        : 'min-h-screen'
                }
            >
                {/* Persistent Subscription Banner (Read-Only or Expiring Soon) */}
                {!isPublicRoute && tenant && tenant.bannerMessage && (
                    <div
                        className={`print:hidden px-4 sm:px-6 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b ${
                            !tenant.isWritable
                                ? 'bg-rose-50 border-rose-200 text-rose-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                    >
                        <div className="flex items-center gap-2">
                            <AlertTriangle
                                size={14}
                                className={`shrink-0 ${!tenant.isWritable ? 'text-rose-600' : 'text-amber-600'}`}
                            />
                            <span>{tenant.bannerMessage}</span>
                        </div>
                        <Link
                            href="/billing"
                            className={`px-3 py-1 rounded-lg font-semibold text-[11px] flex items-center gap-1 transition-colors ${
                                !tenant.isWritable
                                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                                    : 'bg-amber-700 text-white hover:bg-amber-800'
                            }`}
                        >
                            <Crown size={12} />
                            <span>إدارة الباقة والتجديد</span>
                        </Link>
                    </div>
                )}

                {/* Super Admin Support Mode Bar */}
                {!isPublicRoute && user?.isSuperAdmin && pathname !== '/super-admin' && (
                    <div className="print:hidden bg-slate-900 text-slate-200 px-4 sm:px-6 py-1.5 text-[11px] font-medium flex flex-wrap items-center justify-between gap-2 border-b border-slate-800">
                        <div className="flex items-center gap-2">
                            <Shield size={13} className="text-blue-400 shrink-0" />
                            <span>
                                وضع مدير المنصة — تتصفح حالياً:{' '}
                                <strong className="text-white font-semibold">{tenant?.name}</strong> ({tenant?.planNameAr})
                            </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                            <Link
                                href="/super-admin"
                                className="bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-0.5 rounded-md font-semibold flex items-center gap-1 transition-colors"
                            >
                                <span>لوحة السوبر أدمن</span>
                                <ArrowRight size={11} />
                            </Link>
                            <button
                                type="button"
                                onClick={handleExitSupportView}
                                className="text-slate-400 hover:text-white underline text-[11px]"
                            >
                                العودة للافتراضي
                            </button>
                        </div>
                    </div>
                )}

                {children}
            </div>
        </TenantContext.Provider>
    )
}
