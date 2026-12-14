'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import AppSidebar, { type V2User } from './AppSidebar'

interface AppShellContextValue {
    user: V2User | null
    companyName: string
    branches: Array<{ id: number; name: string; code: string }>
    activeBranchId: number
    mobileNavOpen: boolean
    setMobileNavOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const AppShellContext = createContext<AppShellContextValue>({
    user: null,
    companyName: 'المصنع السوداني الماليزي',
    branches: [],
    activeBranchId: 1,
    mobileNavOpen: false,
    setMobileNavOpen: () => {}
})

export function useAppShell() {
    return useContext(AppShellContext)
}

function getCookieValue(name: string): string | null {
    if (typeof document === 'undefined') return null
    const value = `; ${document.cookie}`
    const parts = value.split(`; ${name}=`)
    if (parts.length === 2) return parts.pop()?.split(';').shift() || null
    return null
}

export default function AppShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const [user, setUser] = useState<V2User | null>(null)
    const [companyName, setCompanyName] = useState<string>('المصنع السوداني الماليزي')
    const [branches, setBranches] = useState<Array<{ id: number; name: string; code: string }>>([])
    const [activeBranchId, setActiveBranchId] = useState<number>(1)
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
    const [mobileNavOpen, setMobileNavOpen] = useState(false)

    useEffect(() => {
        try {
            if (window.localStorage.getItem('nizam_v2_sidebar_collapsed') === '1') {
                setSidebarCollapsed(true)
            }
        } catch {}
    }, [])

    const toggleSidebarCollapse = () => {
        setSidebarCollapsed(prev => {
            const next = !prev
            try {
                window.localStorage.setItem('nizam_v2_sidebar_collapsed', next ? '1' : '0')
            } catch {}
            return next
        })
    }

    const loadContext = useCallback(async () => {
        try {
            const [meRes, settingsRes, branchesRes] = await Promise.all([
                fetch('/api/auth/me', { cache: 'no-store' }),
                fetch('/api/settings', { cache: 'no-store' }),
                fetch('/api/branches', { cache: 'no-store' })
            ])

            if (meRes.ok) {
                const me = await meRes.json()
                if (me && !me.error) {
                    setUser(me)
                    if (me.branchId) setActiveBranchId(me.branchId)
                } else {
                    setUser(null)
                }
            } else {
                setUser(null)
            }

            if (settingsRes.ok) {
                const st = await settingsRes.json()
                if (st?.companyName) setCompanyName(st.companyName)
            }

            if (branchesRes.ok) {
                const br = await branchesRes.json()
                if (Array.isArray(br)) setBranches(br)
            }

            const cookieBranch = getCookieValue('active_branch_id')
            if (cookieBranch) {
                const parsed = parseInt(cookieBranch, 10)
                if (!isNaN(parsed)) setActiveBranchId(parsed)
            }
        } catch {
            // Keep existing state on transient error
        }
    }, [])

    const isLoginRoute = pathname === '/login'

    useEffect(() => {
        setMobileNavOpen(false)
        if (isLoginRoute) return
        loadContext()
    }, [pathname, isLoginRoute, loadContext])

    const showAppShell = !isLoginRoute && Boolean(user)

    return (
        <AppShellContext.Provider
            value={{
                user,
                companyName,
                branches,
                activeBranchId,
                mobileNavOpen,
                setMobileNavOpen
            }}
        >
            {showAppShell && user && (
                <AppSidebar
                    user={user}
                    companyName={companyName}
                    branches={branches}
                    activeBranchId={activeBranchId}
                    collapsed={sidebarCollapsed}
                    onToggleCollapse={toggleSidebarCollapse}
                    mobileOpen={mobileNavOpen}
                    onCloseMobile={() => setMobileNavOpen(false)}
                />
            )}

            <div
                className={
                    showAppShell
                        ? `${sidebarCollapsed ? 'lg:pr-[68px]' : 'lg:pr-[252px]'} print:!pr-0 transition-all duration-200 min-h-screen bg-[#f6f8fa]`
                        : 'min-h-screen'
                }
            >
                {children}
            </div>
        </AppShellContext.Provider>
    )
}
