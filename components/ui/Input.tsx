import React from 'react'

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label?: string
    error?: string
    icon?: React.ReactNode
}

const Input: React.FC<InputProps> = ({ label, error, icon, className = '', ...props }) => {
    return (
        <div className="flex flex-col space-y-1.5 w-full">
            {label && <label className="text-xs font-semibold text-slate-700">{label}</label>}
            <div className="relative w-full">
                {icon && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {icon}
                    </div>
                )}
                <input
                    className={`w-full border border-gray-200 rounded-lg px-3.5 py-2 bg-white text-slate-900 font-medium text-sm placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 hover:border-gray-300 transition-all duration-150 ${icon ? 'pr-9' : ''} ${error ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15' : ''} ${className}`}
                    {...props}
                />
            </div>
            {error && <span className="text-xs text-rose-600 font-medium">{error}</span>}
        </div>
    )
}

export default Input
