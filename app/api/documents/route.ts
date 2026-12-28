export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const nowMs = Date.now()
        const docs = await prisma.companyDocument.findMany({
            where: { tenantId: auth.tenantId },
            include: { branch: { select: { id: true, name: true } } },
            orderBy: [{ docNumber: 'desc' }]
        })

        const enriched = docs.map(d => {
            let expiryStatus: 'EXPIRED' | 'EXPIRING_SOON' | 'VALID' | 'NO_EXPIRY' = 'NO_EXPIRY'
            let daysLeft: number | null = null
            if (d.expiryDate) {
                daysLeft = Math.ceil((new Date(d.expiryDate).getTime() - nowMs) / 86400000)
                if (daysLeft < 0) expiryStatus = 'EXPIRED'
                else if (daysLeft <= 30) expiryStatus = 'EXPIRING_SOON'
                else expiryStatus = 'VALID'
            }
            return { ...d, expiryStatus, daysLeft }
        })

        const activeDocs = enriched.filter(d => d.status === 'ACTIVE')

        return NextResponse.json({
            documents: enriched,
            summary: {
                total: enriched.length,
                activeCount: activeDocs.length,
                validCount: activeDocs.filter(d => d.expiryStatus === 'VALID' || d.expiryStatus === 'NO_EXPIRY').length,
                expiringSoonCount: activeDocs.filter(d => d.expiryStatus === 'EXPIRING_SOON').length,
                expiredCount: activeDocs.filter(d => d.expiryStatus === 'EXPIRED').length
            }
        })
    } catch (error) {
        console.error('GET /api/documents error:', error)
        return NextResponse.json({ error: 'تعذر تحميل أرشيف المستندات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const title = String(body.title || '').trim()
        if (!title) return NextResponse.json({ error: 'يرجى إدخال اسم الوثيقة أو الترخيص' }, { status: 400 })

        const category = ['LEGAL', 'TAX', 'CONTRACT', 'FLEET', 'QUALITY', 'HR'].includes(String(body.category))
            ? String(body.category)
            : 'LEGAL'

        const maxNum = await prisma.companyDocument.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { docNumber: true }
        })
        const nextNum = (maxNum._max.docNumber || 0) + 1

        const created = await prisma.companyDocument.create({
            data: {
                tenantId: auth.tenantId,
                branchId: Number(body.branchId) || auth.activeBranchId,
                docNumber: nextNum,
                title,
                category,
                referenceNo: body.referenceNo ? String(body.referenceNo).trim() : null,
                issuer: body.issuer ? String(body.issuer).trim() : null,
                relatedEntity: body.relatedEntity ? String(body.relatedEntity).trim() : null,
                issueDate: body.issueDate ? new Date(body.issueDate) : null,
                expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
                fileUrl: body.fileUrl ? String(body.fileUrl).trim() : null,
                notes: body.notes ? String(body.notes).trim() : null,
                status: 'ACTIVE',
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        await recordAuditLog({
            action: 'DMS_DOCUMENT_CREATED',
            severity: 'INFO',
            entityType: 'COMPANY_DOCUMENT',
            entityId: created.id,
            summary: `أرشفة مستند رسمي #DOC-${String(created.docNumber).padStart(4, '0')} — ${created.title}`,
            after: { title: created.title, category: created.category, referenceNo: created.referenceNo, expiryDate: created.expiryDate },
            auth
        })

        return NextResponse.json({ success: true, document: created }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/documents error:', error)
        return NextResponse.json({ error: error?.message || 'فشل أرشفة المستند' }, { status: 500 })
    }
}
