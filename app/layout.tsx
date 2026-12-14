import './globals.css'
import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google'
import OfflineSyncBanner from '@/components/OfflineSyncBanner'
import PWARegister from '@/components/PWARegister'
import TenantProvider from '@/components/TenantProvider'

const ibmArabic = IBM_Plex_Sans_Arabic({
    subsets: ['arabic', 'latin'],
    weight: ['300', '400', '500', '600', '700'],
    variable: '--font-ibm-arabic',
    display: 'swap'
})

const inter = Inter({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
    variable: '--font-inter',
    display: 'swap'
})

export const metadata: Metadata = {
    title: 'نظام كلاود — منصة إدارة المصانع والشركات متعددة الفروع',
    description:
        'منصة ERP سحابية قابلة للتخصيص بهوية شركتك لإدارة المبيعات والمخازن والفروع المتعددة وتعدد العملات واللوجستيات والمرتبات.',
    manifest: '/manifest.json'
}

export const viewport: Viewport = {
    themeColor: '#ffffff'
}

export default function RootLayout({
    children
}: {
    children: React.ReactNode
}) {
    return (
        <html lang="ar" dir="rtl" className={`${ibmArabic.variable} ${inter.variable}`}>
            <head>
                <link rel="manifest" href="/manifest.json" />
                <meta name="theme-color" content="#ffffff" />
            </head>
            <body className="font-sans bg-[#F6F8FA] text-slate-900 antialiased selection:bg-blue-600 selection:text-white">
                <PWARegister />
                <OfflineSyncBanner />
                <TenantProvider>{children}</TenantProvider>
            </body>
        </html>
    )
}
