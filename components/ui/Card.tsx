import React from 'react'

interface CardProps {
    children: React.ReactNode
    className?: string
    variant?: 'default' | 'glass' | 'gradient' | 'enterprise' | 'glow'
    noPadding?: boolean
    style?: React.CSSProperties
    onClick?: () => void
}

const Card: React.FC<CardProps> = ({
    children,
    className = '',
    variant = 'enterprise',
    noPadding = false,
    style,
    onClick
}) => {
    const variants = {
        default:
            'bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] rounded-2xl transition-colors duration-200 hover:border-slate-300',
        enterprise:
            'bg-white border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] rounded-2xl transition-all duration-200 hover:border-slate-300 hover:shadow-[0_4px_12px_rgba(15,23,42,0.05)]',
        glass:
            'bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.04)] rounded-2xl',
        gradient:
            'bg-gradient-to-br from-white via-white to-slate-50/90 border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] rounded-2xl transition-all duration-200 hover:border-slate-300',
        glow:
            'bg-slate-900 text-white border border-slate-800 shadow-lg rounded-2xl relative overflow-hidden'
    }

    return (
        <div
            onClick={onClick}
            className={`${!noPadding ? 'p-5 md:p-6' : ''} ${variants[variant]} ${onClick ? 'cursor-pointer' : ''} ${className}`}
            style={style}
        >
            {children}
        </div>
    )
}

export default Card
