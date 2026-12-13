export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { BRAND_THEMES, CURRENCY_PRESETS, INDUSTRY_PRESETS, MODULE_CATALOG, SAAS_PLANS } from '@/lib/tenant'

export async function GET() {
    return NextResponse.json({
        plans: Object.values(SAAS_PLANS),
        industries: Object.values(INDUSTRY_PRESETS),
        currencies: CURRENCY_PRESETS,
        themes: BRAND_THEMES,
        modules: MODULE_CATALOG
    })
}
