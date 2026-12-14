export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { resolveUserPermissions } from '@/lib/permissions'

export async function GET(request: Request) {
    try {
        const token = request.headers
            .get('cookie')
            ?.split('; ')
            .find(row => row.startsWith('session_token='))
            ?.split('=')[1]

        if (!token) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const session = await prisma.session.findUnique({
            where: { token },
            include: {
                user: {
                    select: {
                        id: true,
                        username: true,
                        fullName: true,
                        role: true,
                        permissions: true,
                        branchId: true,
                        branch: {
                            select: {
                                id: true,
                                name: true,
                                code: true
                            }
                        }
                    }
                }
            }
        })

        if (!session || session.expiresAt < new Date()) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        return NextResponse.json(
            {
                ...session.user,
                permissions: resolveUserPermissions(session.user.role, session.user.permissions)
            },
            {
                headers: { 'Cache-Control': 'no-store, private' }
            }
        )
    } catch (error) {
        console.error('Auth Error:', error)
        return NextResponse.json({ error: 'Server error' }, { status: 500 })
    }
}
