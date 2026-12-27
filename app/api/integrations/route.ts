export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { isSafePublicHttpsUrl } from '@/lib/webhookSecurity'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin) return NextResponse.json({ error: 'صلاحية المدير مطلوبة' }, { status: 403 })

        const [apiKeys, webhooks] = await Promise.all([
            prisma.tenantApiKey.findMany({
                where: { tenantId: auth.tenantId },
                select: {
                    id: true,
                    name: true,
                    keyPrefix: true,
                    scopes: true,
                    isActive: true,
                    requestCount: true,
                    lastUsedAt: true,
                    createdBy: true,
                    createdAt: true
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.tenantWebhook.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { createdAt: 'desc' }
            })
        ])

        return NextResponse.json({
            apiKeys,
            webhooks: webhooks.map(w => ({
                id: w.id,
                name: w.name,
                targetUrl: w.targetUrl,
                secretPreview: `${w.secret.slice(0, 10)}••••${w.secret.slice(-4)}`,
                events: w.events,
                isActive: w.isActive,
                lastStatusCode: w.lastStatusCode,
                lastError: w.lastError,
                lastDeliveredAt: w.lastDeliveredAt,
                deliveryCount: w.deliveryCount,
                createdBy: w.createdBy,
                createdAt: w.createdAt
            }))
        })
    } catch (error) {
        console.error('GET /api/integrations error:', error)
        return NextResponse.json({ error: 'تعذر تحميل إعدادات التكامل' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin) return NextResponse.json({ error: 'صلاحية المدير مطلوبة' }, { status: 403 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const kind = String(body.kind || '').toUpperCase()

        if (kind === 'API_KEY') {
            const name = String(body.name || '').trim()
            if (!name) return NextResponse.json({ error: 'يرجى إدخال اسم لمفتاح الـ API' }, { status: 400 })

            const rawKey = `mz_live_${crypto.randomBytes(20).toString('hex')}`
            const keyPrefix = rawKey.slice(0, 14)
            const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex')
            const scopes = Array.isArray(body.scopes) && body.scopes.length > 0
                ? body.scopes.join(',')
                : 'read:summary,read:inventory,read:sales,read:accounting'

            const created = await prisma.tenantApiKey.create({
                data: {
                    tenantId: auth.tenantId,
                    name,
                    keyPrefix,
                    keyHash,
                    scopes,
                    isActive: true,
                    createdById: auth.userId,
                    createdBy: auth.displayName
                },
                select: {
                    id: true,
                    name: true,
                    keyPrefix: true,
                    scopes: true,
                    isActive: true,
                    requestCount: true,
                    createdAt: true
                }
            })

            return NextResponse.json({ apiKey: created, rawKey }, { status: 201 })
        }

        if (kind === 'WEBHOOK') {
            const name = String(body.name || '').trim()
            const targetUrl = String(body.targetUrl || '').trim()
            if (!name) return NextResponse.json({ error: 'يرجى إدخال اسم للـ Webhook' }, { status: 400 })
            const urlCheck = isSafePublicHttpsUrl(targetUrl)
            if (!urlCheck.ok) return NextResponse.json({ error: urlCheck.error }, { status: 400 })

            const secret = `whsec_${crypto.randomBytes(18).toString('hex')}`
            const events = Array.isArray(body.events) && body.events.length > 0
                ? body.events.join(',')
                : 'sale.created,production.completed,rfq.awarded,depreciation.posted'

            const created = await prisma.tenantWebhook.create({
                data: {
                    tenantId: auth.tenantId,
                    name,
                    targetUrl,
                    secret,
                    events,
                    isActive: true,
                    createdById: auth.userId,
                    createdBy: auth.displayName
                }
            })

            return NextResponse.json({ webhook: created, signingSecret: secret }, { status: 201 })
        }

        return NextResponse.json({ error: 'نوع التكامل غير معروف' }, { status: 400 })
    } catch (error: any) {
        console.error('POST /api/integrations error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حفظ إعداد التكامل' }, { status: 500 })
    }
}
