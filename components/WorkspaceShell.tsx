'use client'

import React from 'react'
import { usePathname } from 'next/navigation'
import Navbar from './Navbar'
import { useTenant } from './TenantProvider'

interface WorkspaceShellProps {
    children: React.ReactNode
    maxWidthClass?: string
    printable?: boolean
    className?: string
    bodyClassName?: string
}

/**
 * Unified Single-Screen Enterprise Cockpit Shell ("تصميم الشاشة الواحدة")
 * - Desktop (lg+): Locked to the remaining viewport height with 0px outer page scroll.
 *   Inner tables/lists/panes use `flex-1 min-h-0 overflow-auto custom-scrollbar`.
 * - Mobile / Tablet (<lg): Falls back to natural vertical scrolling.
 * - Print (when printable=true): Unwraps fixed heights & hides Navbar cleanly for A4 printing.
 */
export default function WorkspaceShell({
    children,
    maxWidthClass = 'max-w-[1460px]',
    printable = false,
    className = '',
    bodyClassName = ''
}: WorkspaceShellProps) {
    const pathname = usePathname()
    const { tenant, user } = useTenant()

    // Account for persistent top banners (subscription notice or Super Admin support mode bar)
    // so desktop single-screen height never introduces outer scroll even when a banner is active.
    const hasSubBanner = Boolean(tenant?.bannerMessage)
    const hasSupportBar = Boolean(user?.isSuperAdmin && pathname !== '/super-admin')
    const desktopHeightClass =
        hasSubBanner && hasSupportBar
            ? 'lg:h-[calc(100dvh-70px)]'
            : hasSubBanner
            ? 'lg:h-[calc(100dvh-38px)]'
            : hasSupportBar
            ? 'lg:h-[calc(100dvh-34px)]'
            : 'lg:h-[100dvh]'

    return (
        <main
            dir="rtl"
            className={`min-h-screen w-full min-w-0 max-w-full overflow-x-hidden ${desktopHeightClass} lg:overflow-hidden bg-[#f6f8fa] flex flex-col font-sans text-slate-900 ${
                printable
                    ? 'print:h-auto print:min-h-0 print:overflow-visible print:bg-white print:block print:m-0 print:p-0'
                    : ''
            } ${className}`}
        >
            <div className={`shrink-0 ${printable ? 'print:hidden' : ''}`}>
                <Navbar />
            </div>

            <div
                className={`flex-1 min-h-0 min-w-0 flex flex-col ${maxWidthClass} w-full mx-auto px-2.5 sm:px-3.5 py-2 gap-2 ${
                    printable
                        ? 'print:block print:h-auto print:overflow-visible print:max-w-none print:w-full print:p-0'
                        : ''
                } ${bodyClassName}`}
            >
                {children}
            </div>
        </main>
    )
}
