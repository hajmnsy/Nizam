import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { repriceTenantProductsFromFxAndMargin } from '@/lib/pricingSync'

export const dynamic = 'force-dynamic'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const branchId = auth.activeBranchId
        let setting = await prisma.setting.findFirst({
            where: { branchId }
        })

        if (!setting) {
            setting = await prisma.setting.create({
                data: {
                    id: `branch_${branchId}`,
                    companyName: auth.tenant.name,
                    vatRate: 0,
                    exchangeRate: 0,
                    address: auth.tenant.address || null,
                    phone: auth.tenant.phone || null,
                    logoUrl: auth.tenant.logoUrl || null,
                    branchId
                }
            })
        }

        return NextResponse.json(
            {
                ...setting,
                companyName: setting.companyName || auth.tenant.name,
                logoUrl: setting.logoUrl || auth.tenant.logoUrl,
                tenant: auth.tenant
            },
            {
                headers: {
                    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
                }
            }
        )
    } catch (error) {
        console.error('Error fetching settings:', error)
        return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const body = await request.json()
        const {
            companyName, phone, vatRate, address, logoUrl, initialBalance, initialBalanceDate,
            transportCostUSD, fixedMonthlyExpenses, expectedMonthlySupplyTons, targetNetProfitMargin
        } = body

        let existingSetting = await prisma.setting.findFirst({
            where: { branchId }
        })

        const settingId = existingSetting?.id || `branch_${branchId}`

        const updateData: any = {}
        const createData: any = {
            id: settingId,
            companyName: companyName || auth!.tenant.name,
            branchId
        }

        if (companyName !== undefined) { updateData.companyName = companyName; createData.companyName = companyName; }
        if (phone !== undefined) { updateData.phone = phone; createData.phone = phone; }
        if (address !== undefined) { updateData.address = address; createData.address = address; }
        if (logoUrl !== undefined) { updateData.logoUrl = logoUrl; createData.logoUrl = logoUrl; }

        if (vatRate !== undefined) {
            updateData.vatRate = parseFloat(vatRate as string);
            createData.vatRate = parseFloat(vatRate as string);
        }

        if (fixedMonthlyExpenses !== undefined) {
            updateData.fixedMonthlyExpenses = parseFloat(fixedMonthlyExpenses as string) || 0;
            createData.fixedMonthlyExpenses = parseFloat(fixedMonthlyExpenses as string) || 0;
        }

        if (expectedMonthlySupplyTons !== undefined) {
            updateData.expectedMonthlySupplyTons = parseFloat(expectedMonthlySupplyTons as string) || 0;
            createData.expectedMonthlySupplyTons = parseFloat(expectedMonthlySupplyTons as string) || 0;
        }

        if (targetNetProfitMargin !== undefined) {
            updateData.targetNetProfitMargin = parseFloat(targetNetProfitMargin as string) || 0;
            createData.targetNetProfitMargin = parseFloat(targetNetProfitMargin as string) || 0;
        }

        if (transportCostUSD !== undefined) {
            updateData.transportCostUSD = parseFloat(transportCostUSD as string);
            createData.transportCostUSD = parseFloat(transportCostUSD as string);
        }

        if (initialBalance !== undefined && initialBalance !== '') {
            const parsedBalance = isNaN(parseFloat(initialBalance as string)) ? 0 : parseFloat(initialBalance as string);
            updateData.initialBalance = parsedBalance;
            createData.initialBalance = parsedBalance;
        }

        if (initialBalanceDate !== undefined) {
            const parsedDate = (initialBalanceDate && initialBalanceDate.trim() !== '') ? new Date(initialBalanceDate) : null;
            updateData.initialBalanceDate = parsedDate;
            createData.initialBalanceDate = parsedDate;
        }

        const setting = await prisma.setting.upsert({
            where: { id: settingId },
            update: updateData,
            create: createData,
        })

        // Keep targetNetProfitMargin synced across tenant branches & automatically reprice non-scrap products
        let repricedCount = 0
        if (targetNetProfitMargin !== undefined) {
            const marginVal = Math.max(0, parseFloat(targetNetProfitMargin as string) || 0)
            await prisma.setting.updateMany({
                where: { branchId: { in: auth!.tenantBranchIds } },
                data: { targetNetProfitMargin: marginVal }
            })
            const rep = await repriceTenantProductsFromFxAndMargin(prisma, auth!.tenantBranchIds, undefined, marginVal)
            repricedCount = rep.updatedCount
        }

        return NextResponse.json({ ...setting, repricedCount })
    } catch (error: any) {
        console.error('Error updating settings:', error)
        console.error('Error Details:', error?.message || error)
        console.error('Failed Payload Body:', await request.clone().text().catch(() => 'Could not read body'))
        return NextResponse.json({ error: 'Failed to update settings', details: error?.message }, { status: 500 })
    }
}
