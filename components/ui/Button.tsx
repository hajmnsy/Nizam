import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'gradient' | 'glass'
    size?: 'sm' | 'md' | 'lg'
}

const Button: React.FC<ButtonProps> = ({ variant = 'primary', size = 'md', className = '', ...props }) => {
    const baseStyles =
        'rounded-lg font-semibold focus:outline-none focus:ring-2 focus:ring-offset-1 transition-all duration-150 active:scale-[0.99] inline-flex items-center justify-center gap-2 border leading-none disabled:opacity-50 disabled:cursor-not-allowed'

    const variants = {
        primary:
            'bg-blue-700 hover:bg-blue-800 text-white border-blue-700 hover:border-blue-800 focus:ring-blue-600/25 shadow-[0_1px_2px_rgba(29,78,216,0.2)]',
        gradient:
            'bg-blue-700 hover:bg-blue-800 text-white border-blue-700 hover:border-blue-800 focus:ring-blue-600/25 shadow-[0_1px_2px_rgba(29,78,216,0.2)]',
        secondary:
            'bg-white border-gray-200/95 text-slate-700 hover:bg-gray-50 hover:text-slate-900 hover:border-gray-300 focus:ring-slate-400/20 shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
        danger:
            'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 focus:ring-rose-500/25 shadow-[0_1px_2px_rgba(225,29,72,0.18)]',
        outline:
            'bg-white border-gray-300 text-slate-700 hover:bg-gray-50 hover:border-gray-400 focus:ring-slate-400/20',
        glass:
            'bg-white/15 hover:bg-white/25 backdrop-blur-sm border-white/25 text-white focus:ring-white/30'
    }

    const sizes = {
        sm: 'px-3 py-1.5 text-xs',
        md: 'px-4 py-2 text-xs sm:text-sm',
        lg: 'px-5 py-2.5 text-sm',
    }

    return (
        <button
            className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
            {...props}
        />
    )
}

export default Button
