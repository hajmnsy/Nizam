'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { AlertTriangle, Crown, Shield, ArrowRight } from 'lucide-react'
import type { TenantPublic } from '@/lib/tenant'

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
    refreshTenant: () => Promise<void>
}

const TenantContext = createContext<TenantContextValue>({
    loading: true,
    authenticated: false,
    user: null,
    tenant: null,
    branches: [],
    refreshTenant: async () => {}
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

    const refreshTenant = useCallback(async () => {
        try {
            const res = await fetch('/api/auth/me', { cache: 'no-store' })
            if (!res.ok) {
                setUser(null)
                setTenant(null)
                setBranches([])
                return
            }
            const data = await res.json()
            if (data && !data.error) {
                setUser(data)
                setTenant(data.tenant || null)
                setBranches(Array.isArray(data.branches) ? data.branches : [])
            } else {
                setUser(null)
                setTenant(null)
                setBranches([])
            }
        } catch {
            setUser(null)
            setTenant(null)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        refreshTenant()
    }, [pathname, refreshTenant])

    // Apply tenant dynamic branding (page title + CSS primary accent variable)
    useEffect(() => {
        if (tenant) {
            document.documentElement.style.setProperty('--brand-primary', tenant.primaryColor || '#0f172a')
            if (pathname !== '/welcome' && pathname !== '/register') {
                document.title = `${tenant.name} — نظام إدارة الأعمال`
            }
        } else {
            document.documentElement.style.setProperty('--brand-primary', '#0f172a')
            document.title = 'نظام كلاود — منصة إدارة المصانع والشركات متعددة الفروع'
        }
    }, [tenant, pathname])

    const isPublicRoute = pathname === '/welcome' || pathname === '/login' || pathname === '/register'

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
                authenticated: Boolean(user && tenant),
                user,
                tenant,
                branches,
                refreshTenant
            }}
        >
            {/* Persistent Subscription Banner (Read-Only or Expiring Soon) */}
            {!isPublicRoute && tenant && tenant.bannerMessage && (
                <div
                    className={`print:hidden px-4 py-2 text-xs font-black flex flex-wrap items-center justify-between gap-2 ${
                        !tenant.isWritable
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-400 text-slate-950'
                    }`}
                >
                    <div className="flex items-center gap-2">
                        <AlertTriangle size={15} className="shrink-0" />
                        <span>{tenant.bannerMessage}</span>
                    </div>
                    <Link
                        href="/billing"
                        className={`px-3 py-1 rounded-lg font-black text-[11px] flex items-center gap-1 transition-colors ${
                            !tenant.isWritable
                                ? 'bg-white text-rose-700 hover:bg-rose-50'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                    >
                        <Crown size={13} />
                        <span>إدارة الباقة والتجديد الآن</span>
                    </Link>
                </div>
            )}

            {/* Super Admin Support Mode Bar */}
            {!isPublicRoute && user?.isSuperAdmin && pathname !== '/super-admin' && (
                <div className="print:hidden bg-indigo-950 text-indigo-100 px-4 py-1.5 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 border-b border-indigo-800">
                    <div className="flex items-center gap-2">
                        <Shield size={13} className="text-amber-300" />
                        <span>
                            وضع مدير المنصة (Super Admin) — تتصفح حالياً:{' '}
                            <strong className="text-white">{tenant?.name}</strong> ({tenant?.planNameAr})
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <Link
                            href="/super-admin"
                            className="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-0.5 rounded-md font-black flex items-center gap-1"
                        >
                            <span>لوحة السوبر أدمن</span>
                            <ArrowRight size={12} />
                        </Link>
                        <button
                            type="button"
                            onClick={handleExitSupportView}
                            className="text-indigo-200 hover:text-white underline text-[10px]"
                        >
                            العودة للافتراضي
                        </button>
                    </div>
                </div>
            )}

            {children}
        </TenantContext.Provider>
    )
}
