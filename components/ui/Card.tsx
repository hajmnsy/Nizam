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
            'bg-white border border-gray-200/90 shadow-[0_1px_2px_rgba(16,24,40,0.04)] rounded-xl transition-colors duration-150',
        enterprise:
            'bg-white border border-gray-200/90 shadow-[0_1px_2px_rgba(16,24,40,0.04)] rounded-xl transition-colors duration-150 hover:border-gray-300',
        glass:
            'bg-white border border-gray-200/80 shadow-[0_1px_3px_rgba(16,24,40,0.05)] rounded-xl',
        gradient:
            'bg-white border border-gray-200/90 shadow-[0_1px_2px_rgba(16,24,40,0.04)] rounded-xl',
        glow:
            'bg-slate-900 text-white border border-slate-800 shadow-sm rounded-xl relative overflow-hidden'
    }

    return (
        <div
            onClick={onClick}
            className={`${!noPadding ? 'p-5' : ''} ${variants[variant]} ${onClick ? 'cursor-pointer' : ''} ${className}`}
            style={style}
        >
            {children}
        </div>
    )
}

export default Card
