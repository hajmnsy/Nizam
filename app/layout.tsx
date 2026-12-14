import './globals.css'
import type { Metadata, Viewport } from 'next'
import OfflineSyncBanner from '@/components/OfflineSyncBanner'
import PWARegister from '@/components/PWARegister'
import TenantProvider from '@/components/TenantProvider'

export const metadata: Metadata = {
    title: 'ميزان (Mizan ERP) — منصة إدارة المصانع والشركات متعددة الفروع',
    description:
        'منصة ERP مالية وصناعية قابلة للتخصيص بهوية شركتك لإدارة المبيعات والمخازن والفروع المتعددة وتعدد العملات واللوجستيات والمرتبات.',
    manifest: '/manifest.json',
    icons: {
        icon: '/mizan-logo.svg',
        shortcut: '/mizan-logo.svg',
        apple: '/mizan-logo.svg'
    }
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
        <html lang="ar" dir="rtl">
            <head>
                <link rel="icon" href="/mizan-logo.svg" type="image/svg+xml" />
                <link rel="manifest" href="/manifest.json" />
                <meta name="theme-color" content="#ffffff" />
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link
                    href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700&display=swap"
                    rel="stylesheet"
                />
            </head>
            <body className="font-sans bg-[#F6F8FA] text-slate-900 antialiased selection:bg-blue-600 selection:text-white">
                <PWARegister />
                <OfflineSyncBanner />
                <TenantProvider>{children}</TenantProvider>
            </body>
        </html>
    )
}
