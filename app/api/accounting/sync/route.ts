export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/auth'
import { syncAllHistoricalJournals } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function POST() {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير العام مطلوبة لمزامنة القيود التاريخية' }, { status: 403 })
        }

        const summary = await syncAllHistoricalJournals()

        await recordAuditLog({
            action: 'SYNC_HISTORICAL_JOURNALS',
            severity: 'INFO',
            entityType: 'JOURNAL_ENTRY',
            summary: `مزامنة وترحيل (${summary.totalCreated}) قيد محاسبي تلقائي من العمليات التاريخية لدفتر الأستاذ العام`,
            details: summary,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json({ success: true, summary })
    } catch (error: any) {
        console.error('Accounting sync POST error:', error)
        return NextResponse.json({ error: error?.message || 'فشلت عملية المزامنة المحاسبية' }, { status: 500 })
    }
}
