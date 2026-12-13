export type TruckTripStatus = 'LOADING' | 'IN_TRANSIT' | 'ARRIVED' | 'UNLOADED' | 'SETTLED'

export type TruckPaymentCategory =
    | 'FREIGHT'
    | 'WEIGHBRIDGE'
    | 'FUEL'
    | 'TOLLS'
    | 'UNLOADING'
    | 'ENTRY_PERMIT'
    | 'ALLOWANCE'
    | 'OTHER'

export const TRUCK_PAYMENT_CATEGORIES: Array<{
    key: TruckPaymentCategory
    label: string
    shortLabel: string
    emoji: string
    colorClass: string
    excludedFromAgreedCost?: boolean
}> = [
    { key: 'FREIGHT', label: 'تكلفة ترحيل (دفعة من النولون)', shortLabel: 'ترحيل', emoji: '🚛', colorClass: 'bg-blue-50 text-blue-800 border-blue-200' },
    { key: 'WEIGHBRIDGE', label: 'ميزان (رسوم الميزان)', shortLabel: 'ميزان', emoji: '⚖️', colorClass: 'bg-purple-50 text-purple-800 border-purple-200' },
    { key: 'FUEL', label: 'وقود (جازولين / بنزين)', shortLabel: 'وقود', emoji: '⛽', colorClass: 'bg-amber-50 text-amber-800 border-amber-200' },
    { key: 'TOLLS', label: 'عبور ورسوم طريق / بوابات', shortLabel: 'عبور', emoji: '🛣️', colorClass: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    { key: 'UNLOADING', label: 'تفريغ وعتالة', shortLabel: 'تفريغ', emoji: '📦', colorClass: 'bg-teal-50 text-teal-800 border-teal-200' },
    { key: 'ENTRY_PERMIT', label: 'إذن الدخول (تصريح ورسوم دخول)', shortLabel: 'إذن الدخول', emoji: '🪪', colorClass: 'bg-rose-50 text-rose-800 border-rose-200' },
    { key: 'ALLOWANCE', label: 'نثرية / إكرامية سائق (خارج التكلفة)', shortLabel: 'نثرية', emoji: '🍽️', colorClass: 'bg-emerald-50 text-emerald-800 border-emerald-200', excludedFromAgreedCost: true },
    { key: 'OTHER', label: 'مصروفات أخرى (ضمن التكلفة)', shortLabel: 'أخرى', emoji: '📝', colorClass: 'bg-slate-100 text-slate-700 border-slate-300' }
]

export const TRUCK_STATUS_META: Record<
    TruckTripStatus,
    { label: string; badgeClass: string; dotClass: string }
> = {
    LOADING: {
        label: 'قيد التحميل بالمصنع',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
        dotClass: 'bg-slate-500'
    },
    IN_TRANSIT: {
        label: 'في الطريق',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
        dotClass: 'bg-amber-500'
    },
    ARRIVED: {
        label: 'وصلت (بانتظار التفريغ)',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
        dotClass: 'bg-blue-600'
    },
    UNLOADED: {
        label: 'تم التفريغ والاستلام',
        badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-300',
        dotClass: 'bg-indigo-600'
    },
    SETTLED: {
        label: 'مكتملة ومصفّاة مالياً',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
        dotClass: 'bg-emerald-600'
    }
}

export function getCategoryMeta(category?: string | null) {
    const normalized = category === 'MAINTENANCE' ? 'ENTRY_PERMIT' : category
    return (
        TRUCK_PAYMENT_CATEGORIES.find(c => c.key === normalized) ||
        TRUCK_PAYMENT_CATEGORIES[TRUCK_PAYMENT_CATEGORIES.length - 1]
    )
}

export function normalizeTripStatus(status?: string | null): TruckTripStatus {
    if (status === 'LOADING' || status === 'IN_TRANSIT' || status === 'ARRIVED' || status === 'UNLOADED' || status === 'SETTLED') {
        return status
    }
    return 'IN_TRANSIT'
}

export function computeTripFinancials(trip: {
    agreedFreightCost?: number | null
    payments?: Array<{
        category?: string | null
        amount?: number | null
        currency?: string | null
        currencyRate?: number | null
    }>
}) {
    const agreedFreightSDG = Math.max(0, Math.round(Number(trip.agreedFreightCost || 0)))
    const payments = Array.isArray(trip.payments) ? trip.payments : []

    let paidFreightSDG = 0
    let weighbridgeSDG = 0
    let fuelSDG = 0
    let tollsSDG = 0
    let unloadingSDG = 0
    let entryPermitSDG = 0
    let allowanceSDG = 0
    let otherSDG = 0

    for (const p of payments) {
        const rawAmt = Number(p.amount || 0)
        const rate = Number(p.currencyRate || 1)
        const amtSDG = p.currency && p.currency !== 'SDG' && rate > 0 ? Math.round(rawAmt * rate) : Math.round(rawAmt)
        switch (p.category) {
            case 'FREIGHT':
                paidFreightSDG += amtSDG
                break
            case 'WEIGHBRIDGE':
                weighbridgeSDG += amtSDG
                break
            case 'FUEL':
                fuelSDG += amtSDG
                break
            case 'TOLLS':
                tollsSDG += amtSDG
                break
            case 'UNLOADING':
                unloadingSDG += amtSDG
                break
            case 'ENTRY_PERMIT':
            case 'MAINTENANCE':
                entryPermitSDG += amtSDG
                break
            case 'ALLOWANCE':
                allowanceSDG += amtSDG
                break
            default:
                otherSDG += amtSDG
                break
        }
    }

    // All driver payments EXCEPT allowance (النثرية) are deducted from the agreed freight cost
    const deductedFromFreightSDG =
        paidFreightSDG + weighbridgeSDG + fuelSDG + tollsSDG + unloadingSDG + entryPermitSDG + otherSDG
    const extrasTotalSDG = allowanceSDG
    const totalPaidToDriverSDG = deductedFromFreightSDG + allowanceSDG
    const remainingFreightSDG = Math.max(0, agreedFreightSDG - deductedFromFreightSDG)
    const totalTripCostSDG = Math.max(agreedFreightSDG, deductedFromFreightSDG) + allowanceSDG

    return {
        agreedFreightSDG,
        paidFreightSDG,
        deductedFromFreightSDG,
        remainingFreightSDG,
        weighbridgeSDG,
        fuelSDG,
        tollsSDG,
        unloadingSDG,
        entryPermitSDG,
        maintenanceSDG: entryPermitSDG,
        allowanceSDG,
        otherSDG,
        extrasTotalSDG,
        totalPaidToDriverSDG,
        totalTripCostSDG,
        paymentsCount: payments.length
    }
}
