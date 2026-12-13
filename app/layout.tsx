import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Cairo } from 'next/font/google'
import OfflineSyncBanner from '@/components/OfflineSyncBanner'
import PWARegister from '@/components/PWARegister'
import TenantProvider from '@/components/TenantProvider'

const cairo = Cairo({
    subsets: ['arabic', 'latin'],
    weight: ['300', '400', '500', '600', '700', '800', '900'],
    variable: '--font-cairo'
})

export const metadata: Metadata = {
    title: 'نظام كلاود — منصة إدارة المصانع والشركات متعددة الفروع',
    description:
        'منصة ERP سحابية قابلة للتخصيص بهوية شركتك لإدارة المبيعات والمخازن والفروع المتعددة وتعدد العملات واللوجستيات والمرتبات.',
    manifest: '/manifest.json'
}

export const viewport: Viewport = {
    themeColor: '#0f172a'
}

export default function RootLayout({
    children
}: {
    children: React.ReactNode
}) {
    return (
        <html lang="ar" dir="rtl" className={cairo.variable}>
            <head>
                <link rel="manifest" href="/manifest.json" />
                <meta name="theme-color" content="#0f172a" />
            </head>
            <body className={`${cairo.className} bg-slate-50 text-slate-900 antialiased selection:bg-indigo-500 selection:text-white`}>
                <PWARegister />
                <OfflineSyncBanner />
                <TenantProvider>{children}</TenantProvider>
            </body>
        </html>
    )
}
