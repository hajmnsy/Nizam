export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { cookies } from 'next/headers'

export async function POST() {
    try {
        const cookieStore = cookies()
        const token = cookieStore.get('session_token')?.value

        if (token) {
            await prisma.session.deleteMany({
                where: { token }
            })
        }

        const response = NextResponse.json(
            { success: true },
            { headers: { 'Cache-Control': 'no-store, private' } }
        )
        response.cookies.set('session_token', '', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            expires: new Date(0),
            sameSite: 'lax'
        })
        response.cookies.set('saas_active_tenant_id', '', {
            httpOnly: true,
            path: '/',
            expires: new Date(0),
            sameSite: 'lax'
        })
        response.cookies.set('active_branch_id', '', {
            httpOnly: false,
            path: '/',
            expires: new Date(0),
            sameSite: 'lax'
        })

        return response
    } catch (error) {
        console.error('Logout error:', error)
        return NextResponse.json({ error: 'حدث خطأ' }, { status: 500 })
    }
}
