import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_PAGE_PATHS = new Set(['/', '/welcome', '/login', '/register'])

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // Allow public pages & public SaaS/Auth APIs + Tokenized Customer/Supplier Portals + API-Key v1 Endpoints
    if (
        PUBLIC_PAGE_PATHS.has(pathname) ||
        pathname.startsWith('/portal/') ||
        pathname.startsWith('/api/portal/') ||
        pathname.startsWith('/supplier-portal/') ||
        pathname.startsWith('/api/supplier-portal/') ||
        pathname.startsWith('/api/v1/') ||
        pathname === '/api/auth/login' ||
        pathname === '/api/auth/logout' ||
        pathname === '/api/auth/me' ||
        pathname === '/api/saas/register' ||
        pathname === '/api/saas/plans' ||
        pathname === '/manifest.json' ||
        pathname === '/sw.js' ||
        pathname === '/offline.html'
    ) {
        return NextResponse.next()
    }

    // Allow static files
    if (
        pathname.startsWith('/_next/') ||
        pathname.startsWith('/favicon') ||
        pathname.endsWith('.png') ||
        pathname.endsWith('.jpg') ||
        pathname.endsWith('.webp') ||
        pathname.endsWith('.ico') ||
        pathname.endsWith('.svg') ||
        pathname.endsWith('.json')
    ) {
        return NextResponse.next()
    }

    const token = request.cookies.get('session_token')?.value
    if (!token) {
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
        const loginUrl = new URL('/login', request.url)
        return NextResponse.redirect(loginUrl)
    }

    return NextResponse.next()
}

export const config = {
    matcher: ['/((?!_next/static|_next/image).*)']
}
