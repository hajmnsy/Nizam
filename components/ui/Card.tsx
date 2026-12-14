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
        default: 'bg-white border border-gray-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors duration-150',
        enterprise: 'bg-white border border-gray-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors duration-150',
        glass: 'bg-white/95 backdrop-blur-md border border-gray-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
        gradient: 'bg-white border border-gray-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
        glow: 'bg-white border border-blue-200/80 rounded-xl shadow-[0_2px_8px_rgba(29,78,216,0.06)] relative overflow-hidden'
    }

    return (
        <div
            onClick={onClick}
            className={`${!noPadding ? 'p-5' : ''} ${variants[variant]} ${onClick ? 'cursor-pointer hover:border-gray-300' : ''} ${className}`}
            style={style}
        >
            {children}
        </div>
    )
}

export default Card
