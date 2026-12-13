export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const [activeBranch, tenantBranches] = await Promise.all([
            prisma.branch.findUnique({
                where: { id: auth.activeBranchId },
                select: { id: true, name: true, code: true, address: true, phone: true }
            }),
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true, address: true, phone: true },
                orderBy: { id: 'asc' }
            })
        ])

        return NextResponse.json(
            {
                id: auth.userId,
                username: auth.username,
                fullName: auth.fullName,
                displayName: auth.displayName,
                role: auth.role,
                isSuperAdmin: auth.isSuperAdmin,
                isAdmin: auth.isAdmin,
                permissions: auth.permissions,
                branchId: auth.assignedBranchId,
                activeBranchId: auth.activeBranchId,
                branch: activeBranch,
                tenantId: auth.tenantId,
                tenant: auth.tenant,
                branches: tenantBranches
            },
            {
                headers: {
                    'Cache-Control': 'no-store, no-cache, must-revalidate, private'
                }
            }
        )
    } catch (error) {
        console.error('Auth Error:', error)
        return NextResponse.json({ error: 'Server error' }, { status: 500 })
    }
}
