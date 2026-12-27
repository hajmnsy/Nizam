export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { isSafePublicHttpsUrl } from '@/lib/webhookSecurity'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin) return NextResponse.json({ error: 'صلاحية المدير مطلوبة' }, { status: 403 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const body = await request.json()
        const kind = String(body.kind || '').toUpperCase()
        const action = String(body.action || '').toUpperCase()

        if (kind === 'API_KEY') {
            const existing = await prisma.tenantApiKey.findFirst({ where: { id, tenantId: auth.tenantId } })
            if (!existing) return NextResponse.json({ error: 'مفتاح الـ API غير موجود' }, { status: 404 })
            const updated = await prisma.tenantApiKey.update({
                where: { id },
                data: { isActive: typeof body.isActive === 'boolean' ? body.isActive : !existing.isActive }
            })
            return NextResponse.json({ success: true, isActive: updated.isActive })
        }

        if (kind === 'WEBHOOK') {
            const wh = await prisma.tenantWebhook.findFirst({ where: { id, tenantId: auth.tenantId } })
            if (!wh) return NextResponse.json({ error: 'رابط الـ Webhook غير موجود' }, { status: 404 })

            if (action === 'TEST_PING') {
                const urlCheck = isSafePublicHttpsUrl(wh.targetUrl)
                if (!urlCheck.ok) return NextResponse.json({ error: urlCheck.error }, { status: 400 })

                const payload = JSON.stringify({
                    event: 'mizan.ping',
                    tenantId: auth.tenantId,
                    timestamp: new Date().toISOString(),
                    message: 'Mizan ERP Webhook connectivity test'
                })
                const signature = crypto.createHmac('sha256', wh.secret).update(payload).digest('hex')

                let statusCode = 0
                let errMsg: string | null = null
                try {
                    const controller = new AbortController()
                    const timer = setTimeout(() => controller.abort(), 5000)
                    const resp = await fetch(wh.targetUrl, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-Mizan-Event': 'mizan.ping',
                            'X-Mizan-Signature': `sha256=${signature}`
                        },
                        body: payload,
                        signal: controller.signal
                    })
                    clearTimeout(timer)
                    statusCode = resp.status
                    if (!resp.ok) errMsg = `HTTP ${resp.status}`
                } catch (e: any) {
                    errMsg = e?.name === 'AbortError' ? 'انتهت مهلة الاتصال (5 ثوانٍ)' : e?.message || 'فشل الاتصال بالرابط'
                }

                await prisma.tenantWebhook.update({
                    where: { id: wh.id },
                    data: {
                        lastStatusCode: statusCode || null,
                        lastError: errMsg,
                        lastDeliveredAt: new Date(),
                        deliveryCount: { increment: 1 }
                    }
                })

                return NextResponse.json({
                    ok: statusCode >= 200 && statusCode < 300,
                    statusCode,
                    error: errMsg
                })
            }

            const updated = await prisma.tenantWebhook.update({
                where: { id },
                data: { isActive: typeof body.isActive === 'boolean' ? body.isActive : !wh.isActive }
            })
            return NextResponse.json({ success: true, isActive: updated.isActive })
        }

        return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 })
    } catch (error: any) {
        console.error('PUT /api/integrations/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل التحديث' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin) return NextResponse.json({ error: 'صلاحية المدير مطلوبة' }, { status: 403 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        const { searchParams } = new URL(request.url)
        const kind = String(searchParams.get('kind') || '').toUpperCase()
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        if (kind === 'API_KEY') {
            await prisma.tenantApiKey.deleteMany({ where: { id, tenantId: auth.tenantId } })
            return NextResponse.json({ success: true })
        }
        if (kind === 'WEBHOOK') {
            await prisma.tenantWebhook.deleteMany({ where: { id, tenantId: auth.tenantId } })
            return NextResponse.json({ success: true })
        }
        return NextResponse.json({ error: 'حدد نوع التكامل المطلوب حذفه' }, { status: 400 })
    } catch (error: any) {
        console.error('DELETE /api/integrations/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر الحذف' }, { status: 500 })
    }
}
