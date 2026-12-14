'use client'

import React from 'react'

interface MizanLogoProps {
    size?: number
    className?: string
}

export function MizanLogoMark({ size = 36, className = '' }: MizanLogoProps) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={`shrink-0 ${className}`}
            aria-label="شعار ميزان ERP"
        >
            <defs>
                <linearGradient id="mizanMarkGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#2563EB" />
                    <stop offset="100%" stopColor="#1E3A8A" />
                </linearGradient>
            </defs>
            <rect width="64" height="64" rx="16" fill="url(#mizanMarkGrad)" />
            <rect x="1.25" y="1.25" width="61.5" height="61.5" rx="14.75" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1.5" />
            {/* Horizontal Architectural Balance Beam */}
            <rect x="12" y="19.5" width="40" height="5.2" rx="0.8" fill="#FFFFFF" />
            {/* Central Precision Fulcrum Pillar */}
            <path d="M32 26.2L40.2 44.5H35L32 37.6L29 44.5H23.8L32 26.2Z" fill="#FFFFFF" />
            {/* Left Scale Cradle & Pan */}
            <path d="M17.25 24.7L13.4 33.8M17.25 24.7L21.1 33.8" stroke="#FFFFFF" strokeWidth="2.7" strokeLinecap="butt" />
            <path d="M10 36.2H24.5L22.6 41.2H11.9L10 36.2Z" fill="#FFFFFF" />
            {/* Right Scale Cradle & Pan */}
            <path d="M46.75 24.7L42.9 33.8M46.75 24.7L50.6 33.8" stroke="#FFFFFF" strokeWidth="2.7" strokeLinecap="butt" />
            <path d="M39.5 36.2H54L52.1 41.2H41.4L39.5 36.2Z" fill="#FFFFFF" />
        </svg>
    )
}

export function MizanWordmark({
    size = 36,
    subtitle = 'منصة إدارة المصانع والشركات متعددة الفروع',
    showSubtitle = true
}: {
    size?: number
    subtitle?: string
    showSubtitle?: boolean
}) {
    return (
        <div className="flex items-center gap-2.5">
            <MizanLogoMark size={size} className="shadow-[0_2px_6px_rgba(29,78,216,0.24)] rounded-lg" />
            <div>
                <div className="font-bold text-sm sm:text-base text-slate-900 tracking-tight flex items-center gap-1.5 leading-tight">
                    <span>ميزان</span>
                    <span
                        dir="ltr"
                        className="text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 px-1.5 py-0.5 rounded"
                    >
                        Mizan ERP
                    </span>
                </div>
                {showSubtitle && (
                    <div className="text-[11px] text-slate-500 hidden sm:block mt-0.5">
                        {subtitle}
                    </div>
                )}
            </div>
        </div>
    )
}
