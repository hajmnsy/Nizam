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
        if (isNaN(id)) return NextResponse.json({ error: 'معرف المورد غير صالح' }, { status: 400 })

        const supplier = await prisma.supplier.findFirst({
            where: { id, branchId: { in: auth.tenantBranchIds } },
            select: { id: true, name: true, company: true, phone: true, portalToken: true }
        })
        if (!supplier) return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })

        const body = await request.json().catch(() => ({}))
        const shouldRegenerate = body?.regenerate === true

        let token = supplier.portalToken
        if (!token || shouldRegenerate) {
            token = crypto.randomBytes(12).toString('hex')
            await prisma.supplier.update({
                where: { id: supplier.id },
                data: { portalToken: token }
            })
        }

        return NextResponse.json({
            portalToken: token,
            portalPath: `/supplier-portal/${token}`,
            supplierName: supplier.name,
            supplierCompany: supplier.company,
            supplierPhone: supplier.phone
        })
    } catch (error: any) {
        console.error('POST /api/suppliers/[id]/portal-token error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر إنشاء رابط بوابة المورد' }, { status: 500 })
    }
}
