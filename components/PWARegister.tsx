'use client'

import { useEffect } from 'react'

declare global {
    interface Window {
        __mizanDeferredInstallPrompt?: any
        __mizanPwaInstalled?: boolean
    }
}

export default function PWARegister() {
    useEffect(() => {
        if (typeof window === 'undefined') return

        // 1. Register Service Worker
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js').then((registration) => {
                    console.log('[PWA] Mizan Service Worker registered with scope:', registration.scope)

                    const criticalRoutes = [
                        '/sales/new',
                        '/sales',
                        '/warehouse',
                        '/inventory'
                    ]

                    if ('requestIdleCallback' in window) {
                        (window as any).requestIdleCallback(() => {
                            criticalRoutes.forEach(route => {
                                fetch(route, { cache: 'no-store' }).catch(() => {})
                            })
                        })
                    } else {
                        setTimeout(() => {
                            criticalRoutes.forEach(route => {
                                fetch(route, { cache: 'no-store' }).catch(() => {})
                            })
                        }, 3000)
                    }
                }).catch((error) => {
                    console.warn('[PWA] Service Worker registration failed:', error)
                })
            })
        }

        // 2. Capture PWA Install Prompt and expose it cleanly to the Top Navbar
        //    (so no floating toast EVER blocks bottom Save/Submit action buttons!)
        const handleBeforeInstall = (e: any) => {
            e.preventDefault()
            window.__mizanDeferredInstallPrompt = e
            window.dispatchEvent(new Event('mizan-pwa-ready'))
        }

        const handleAppInstalled = () => {
            window.__mizanDeferredInstallPrompt = null
            window.__mizanPwaInstalled = true
            window.dispatchEvent(new Event('mizan-pwa-installed'))
            console.log('[PWA] Mizan app successfully installed locally!')
        }

        window.addEventListener('beforeinstallprompt', handleBeforeInstall)
        window.addEventListener('appinstalled', handleAppInstalled)

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
            window.removeEventListener('appinstalled', handleAppInstalled)
        }
    }, [])

    return null
}
