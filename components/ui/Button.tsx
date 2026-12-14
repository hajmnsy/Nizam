import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'gradient' | 'glass'
    size?: 'sm' | 'md' | 'lg'
}

const Button: React.FC<ButtonProps> = ({ variant = 'primary', size = 'md', className = '', ...props }) => {
    const baseStyles =
        'rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-offset-1 transition-all duration-150 active:scale-[0.99] inline-flex items-center justify-center gap-2 border leading-none disabled:opacity-50 disabled:cursor-not-allowed'
    const variants = {
        primary:
            'bg-slate-900 hover:bg-slate-800 text-white border-slate-900 focus:ring-slate-900/20 shadow-xs',
        gradient:
            'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 focus:ring-indigo-500/25 shadow-xs',
        secondary:
            'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 focus:ring-slate-400/20 shadow-xs',
        danger:
            'bg-rose-600 text-white border-rose-600 hover:bg-rose-700 focus:ring-rose-500/20 shadow-xs',
        outline:
            'bg-transparent border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400 focus:ring-slate-400/20',
        glass:
            'bg-white/95 border-slate-200 text-slate-800 hover:bg-slate-50 hover:border-slate-300 focus:ring-slate-300/30 shadow-xs'
    }

    const sizes = {
        sm: 'px-3 py-2 text-xs',
        md: 'px-4 py-2.5 text-sm',
        lg: 'px-5 py-3 text-sm'
    }

    return <button className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`} {...props} />
}

export default Button
