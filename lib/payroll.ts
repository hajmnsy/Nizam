import { prisma } from '@/lib/prisma'
import { getSudanDateStr } from '@/lib/bankReceipt'

export interface ResolvedPayrollRate {
    monthKey: string // YYYY-MM
    effectiveDate: string // YYYY-MM-01
    rate: number
    source: 'MANUAL_LOCKED' | 'AUTO_FIRST_DAY' | 'AUTO_CARRIED_OVER' | 'AUTO_FIRST_IN_MONTH' | 'CURRENT_SETTING'
    isLocked: boolean
    notes?: string | null
    setByName?: string | null
    updatedAt?: string | null
}

/**
 * Normalize or default a YYYY-MM month key in Sudan local time (UTC+2).
 */
export function normalizeMonthKey(input?: string | null): string {
    if (input && /^\d{4}-\d{2}/.test(input.trim())) {
        return input.trim().slice(0, 7)
    }
    return getSudanDateStr().slice(0, 7)
}

/**
 * Returns the exact UTC date boundaries for a Sudan-time (UTC+2) calendar month.
 */
export function getMonthDateBoundsSudan(monthKey: string): { startOfMonth: Date; endOfMonth: Date; firstDayEnd: Date } {
    const [yearStr, monthStr] = monthKey.split('-')
    const year = parseInt(yearStr, 10)
    const month = parseInt(monthStr, 10) // 1..12
    const lastDay = new Date(year, month, 0).getDate()
    const mm = String(month).padStart(2, '0')
    const dd = String(lastDay).padStart(2, '0')

    return {
        startOfMonth: new Date(`${year}-${mm}-01T00:00:00.000+02:00`),
        firstDayEnd: new Date(`${year}-${mm}-01T23:59:59.999+02:00`),
        endOfMonth: new Date(`${year}-${mm}-${dd}T23:59:59.999+02:00`)
    }
}

/**
 * Resolves the USD -> SDG exchange rate effective on the 1st day of `monthKey` (YYYY-MM).
 * Priority:
 *  1. Locked/confirmed record in `MonthlyPayrollRate` for `monthKey`.
 *  2. Latest `ExchangeRateHistory` (USD) logged ON the 1st day of `monthKey` (`YYYY-MM-01`).
 *  3. Latest `ExchangeRateHistory` (USD) logged BEFORE the end of the 1st day (rate in effect on day 1).
 *  4. Earliest `ExchangeRateHistory` (USD) logged inside `monthKey` (if system started mid-month).
 *  5. Current `Setting.exchangeRate` fallback.
 */
export async function resolveFirstOfMonthRate(
    monthKeyInput?: string | null,
    branchId?: number,
    tenantId?: number,
    tenantBranchIds?: number[]
): Promise<ResolvedPayrollRate> {
    const monthKey = normalizeMonthKey(monthKeyInput)
    const effectiveDate = `${monthKey}-01`
    const { startOfMonth, firstDayEnd, endOfMonth } = getMonthDateBoundsSudan(monthKey)

    // Resolve tenantId from branchId if caller didn't pass tenantId explicitly
    let resolvedTenantId = tenantId
    let resolvedBranchIds = tenantBranchIds
    if ((!resolvedTenantId || !resolvedBranchIds) && branchId) {
        const b = await prisma.branch.findUnique({ where: { id: branchId }, select: { tenantId: true } })
        if (b) {
            resolvedTenantId = b.tenantId
            if (!resolvedBranchIds) {
                const siblings = await prisma.branch.findMany({ where: { tenantId: b.tenantId }, select: { id: true } })
                resolvedBranchIds = siblings.map(s => s.id)
            }
        }
    }

    const branchScope =
        resolvedBranchIds && resolvedBranchIds.length > 0
            ? { in: resolvedBranchIds }
            : branchId
            ? branchId
            : undefined

    // 1. Check explicitly locked/saved MonthlyPayrollRate strictly within this Tenant
    const locked = resolvedTenantId
        ? await prisma.monthlyPayrollRate.findUnique({
              where: { tenantId_monthKey: { tenantId: resolvedTenantId, monthKey } }
          })
        : null
    if (locked && locked.rate > 0) {
        return {
            monthKey,
            effectiveDate: locked.effectiveDate || effectiveDate,
            rate: locked.rate,
            source: (locked.source as ResolvedPayrollRate['source']) || 'MANUAL_LOCKED',
            isLocked: true,
            notes: locked.notes,
            setByName: locked.setByName,
            updatedAt: locked.updatedAt.toISOString()
        }
    }

    // 2. Check USD rate recorded ON the 1st day of the month within this Tenant's branches
    const onFirstDay = await prisma.exchangeRateHistory.findFirst({
        where: {
            ...(branchScope ? { branchId: branchScope } : {}),
            currency: 'USD',
            rate: { gt: 0 },
            createdAt: { gte: startOfMonth, lte: firstDayEnd }
        },
        orderBy: { createdAt: 'desc' }
    })
    if (onFirstDay) {
        return {
            monthKey,
            effectiveDate,
            rate: onFirstDay.rate,
            source: 'AUTO_FIRST_DAY',
            isLocked: false,
            setByName: onFirstDay.updatedBy,
            updatedAt: onFirstDay.createdAt.toISOString()
        }
    }

    // 3. Check last USD rate recorded prior to/on the 1st day
    const carriedIntoFirstDay = await prisma.exchangeRateHistory.findFirst({
        where: {
            ...(branchScope ? { branchId: branchScope } : {}),
            currency: 'USD',
            rate: { gt: 0 },
            createdAt: { lte: firstDayEnd }
        },
        orderBy: { createdAt: 'desc' }
    })
    if (carriedIntoFirstDay) {
        return {
            monthKey,
            effectiveDate,
            rate: carriedIntoFirstDay.rate,
            source: 'AUTO_CARRIED_OVER',
            isLocked: false,
            setByName: carriedIntoFirstDay.updatedBy,
            updatedAt: carriedIntoFirstDay.createdAt.toISOString()
        }
    }

    // 4. Earliest USD rate recorded during the month itself
    const firstInMonth = await prisma.exchangeRateHistory.findFirst({
        where: {
            ...(branchScope ? { branchId: branchScope } : {}),
            currency: 'USD',
            rate: { gt: 0 },
            createdAt: { gte: startOfMonth, lte: endOfMonth }
        },
        orderBy: { createdAt: 'asc' }
    })
    if (firstInMonth) {
        return {
            monthKey,
            effectiveDate,
            rate: firstInMonth.rate,
            source: 'AUTO_FIRST_IN_MONTH',
            isLocked: false,
            setByName: firstInMonth.updatedBy,
            updatedAt: firstInMonth.createdAt.toISOString()
        }
    }

    // 5. Fallback to current Setting.exchangeRate strictly within this Tenant's branches
    const setting = branchId
        ? await prisma.setting.findFirst({
              where: { branchId },
              select: { exchangeRate: true, updatedAt: true }
          })
        : null
    const fallbackSetting = setting?.exchangeRate
        ? setting
        : branchScope
        ? await prisma.setting.findFirst({
              where: { branchId: branchScope, exchangeRate: { gt: 0 } },
              select: { exchangeRate: true, updatedAt: true }
          })
        : null

    return {
        monthKey,
        effectiveDate,
        rate: fallbackSetting?.exchangeRate || 0,
        source: 'CURRENT_SETTING',
        isLocked: false,
        updatedAt: fallbackSetting?.updatedAt?.toISOString() || null
    }
}
