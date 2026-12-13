import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/auth'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const { branchId } = await request.json()
        const targetBranchId = parseInt(String(branchId), 10)
        if (isNaN(targetBranchId) || !auth.tenantBranchIds.includes(targetBranchId)) {
            return NextResponse.json({ error: 'الفرع المحدد غير موجود داخل منشأتك' }, { status: 403 })
        }

        if (!auth.isAdmin && auth.assignedBranchId !== null && auth.assignedBranchId !== targetBranchId) {
            return NextResponse.json({ error: 'غير مسموح لك بالدخول إلى فروع أخرى' }, { status: 403 })
        }

        const cookieStore = cookies()
        cookieStore.set('active_branch_id', targetBranchId.toString(), {
            path: '/',
            maxAge: 30 * 24 * 60 * 60,
            httpOnly: false,
            sameSite: 'lax'
        })

        return NextResponse.json({ success: true, activeBranchId: targetBranchId })
    } catch (error) {
        console.error('Error switching branch:', error)
        return NextResponse.json({ error: 'Failed to switch branch' }, { status: 500 })
    }
}
