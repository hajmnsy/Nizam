export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getAuthContext, assertTenantWritable } from '@/lib/auth'
import { syncAllHistoricalJournals } from '@/lib/accounting'

export async function POST() {
    try {
        const auth = await getAuthContext()
        const writeGuard = assertTenantWritable(auth)
        if (writeGuard) return writeGuard
        if (!auth!.isAdmin) return NextResponse.json({ error: 'للمدير العام فقط' }, { status: 403 })

        const summary = await syncAllHistoricalJournals(auth!.tenantId, auth!.tenantBranchIds)
        return NextResponse.json({ success: true, summary })
    } catch (error) {
        console.error('Error syncing historical journals:', error)
        return NextResponse.json({ error: 'تعذر مزامنة القيود المحاسبية' }, { status: 500 })
    }
}
