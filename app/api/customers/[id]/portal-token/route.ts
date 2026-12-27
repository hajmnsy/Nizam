export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'

export async function POST(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف العميل غير صالح' }, { status: 400 })

        const customer = await prisma.customer.findFirst({
            where: { id, branchId: { in: auth.tenantBranchIds } },
            select: { id: true, name: true, phone: true, portalToken: true }
        })
        if (!customer) return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })

        const body = await request.json().catch(() => ({}))
        const shouldRegenerate = body?.regenerate === true

        let token = customer.portalToken
        if (!token || shouldRegenerate) {
            token = crypto.randomBytes(12).toString('hex')
            await prisma.customer.update({
                where: { id: customer.id },
                data: { portalToken: token }
            })
        }

        return NextResponse.json({
            portalToken: token,
            portalPath: `/portal/${token}`,
            customerName: customer.name,
            customerPhone: customer.phone
        })
    } catch (error: any) {
        console.error('POST /api/customers/[id]/portal-token error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر إنشاء رابط بوابة العميل' }, { status: 500 })
    }
}
