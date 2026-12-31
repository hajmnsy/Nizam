import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'gradient' | 'glass'
    size?: 'sm' | 'md' | 'lg'
}

const COLOR_NAMES =
    'white|black|transparent|current|(?:slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\\d{2,3}(?:/\\d{1,3})?'

const BG_COLOR_RE = new RegExp(`(?:^|\\s)bg-(?:${COLOR_NAMES})(?:\\s|$)`)
const HOVER_BG_RE = /(?:^|\s)hover:bg-/
const TEXT_COLOR_RE = new RegExp(`(?:^|\\s)text-(?:${COLOR_NAMES})(?:\\s|$)`)
const HOVER_TEXT_RE = /(?:^|\s)hover:text-/
const BORDER_COLOR_RE = new RegExp(`(?:^|\\s)border-(?:${COLOR_NAMES})(?:\\s|$)`)
const LIGHT_BG_RE =
    /(?:^|\s)bg-(?:white|(?:slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-(?:50|100|200))(?:\/\d+)?(?:\s|$)/

interface VariantTokens {
    bg: string
    hoverBg: string
    text: string
    hoverText?: string
    border: string
    extra: string
}

const VARIANT_TOKENS: Record<NonNullable<ButtonProps['variant']>, VariantTokens> = {
    primary: {
        bg: 'bg-blue-700',
        hoverBg: 'hover:bg-blue-800',
        text: 'text-white',
        border: 'border-blue-700 hover:border-blue-800',
        extra: 'focus:ring-blue-600/20 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
    },
    gradient: {
        bg: 'bg-blue-700',
        hoverBg: 'hover:bg-blue-800',
        text: 'text-white',
        border: 'border-blue-700 hover:border-blue-800',
        extra: 'focus:ring-blue-600/20 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
    },
    secondary: {
        bg: 'bg-white',
        hoverBg: 'hover:bg-gray-50',
        text: 'text-slate-700',
        hoverText: 'hover:text-slate-900',
        border: 'border-gray-300 hover:border-gray-400',
        extra: 'focus:ring-slate-400/20 shadow-[0_1px_2px_rgba(16,24,40,0.04)]'
    },
    danger: {
        bg: 'bg-rose-600',
        hoverBg: 'hover:bg-rose-700',
        text: 'text-white',
        border: 'border-rose-600',
        extra: 'focus:ring-rose-500/20 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
    },
    outline: {
        bg: 'bg-white',
        hoverBg: 'hover:bg-gray-50',
        text: 'text-slate-700',
        border: 'border-gray-300 hover:border-gray-400',
        extra: 'focus:ring-slate-400/20'
    },
    glass: {
        bg: 'bg-white/15',
        hoverBg: 'hover:bg-white/25',
        text: 'text-white',
        border: 'border-white/25',
        extra: 'backdrop-blur-md focus:ring-white/25'
    }
}

const Button: React.FC<ButtonProps> = ({ variant = 'primary', size = 'md', className = '', ...props }) => {
    const baseStyles =
        'rounded-lg font-semibold focus:outline-none focus:ring-2 focus:ring-offset-1 transition-all duration-150 active:scale-[0.99] inline-flex items-center justify-center gap-2 border leading-none disabled:opacity-50 disabled:cursor-not-allowed'

    const tok = VARIANT_TOKENS[variant] || VARIANT_TOKENS.primary
    const hasCustomBg = BG_COLOR_RE.test(className)
    const hasCustomHoverBg = HOVER_BG_RE.test(className)
    const hasCustomText = TEXT_COLOR_RE.test(className)
    const hasCustomHoverText = HOVER_TEXT_RE.test(className)
    const hasCustomBorder = BORDER_COLOR_RE.test(className)
    const hasLightBg = LIGHT_BG_RE.test(className)

    const resolvedVariantClasses = [
        hasCustomBg ? '' : tok.bg,
        hasCustomHoverBg || hasCustomBg ? '' : tok.hoverBg,
        // Never allow default `text-white` to override caller text color OR sit on a caller's light background
        hasCustomText ? '' : hasLightBg ? 'text-slate-800' : tok.text,
        hasCustomHoverText || hasCustomText ? '' : tok.hoverText || '',
        // Avoid stray blue border when caller provides a custom solid or light background without an explicit border
        hasCustomBorder ? '' : hasLightBg ? 'border-slate-300' : hasCustomBg ? 'border-transparent' : tok.border,
        hasCustomBg ? '' : tok.extra
    ]
        .filter(Boolean)
        .join(' ')

    const sizes = {
        sm: 'px-3 py-2 text-xs',
        md: 'px-3.5 py-2.5 text-xs sm:text-sm',
        lg: 'px-4 py-2.5 text-sm'
    }

    return <button className={`${baseStyles} ${resolvedVariantClasses} ${sizes[size]} ${className}`} {...props} />
}

export default Button
