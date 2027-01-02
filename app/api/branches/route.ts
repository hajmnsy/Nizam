import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { INDUSTRY_PRESETS } from '@/lib/tenant'
import { ensureChartOfAccounts } from '@/lib/accounting'
import { formatBranchBankName } from '@/lib/companyBanks'
import { recordAuditLog } from '@/lib/audit'

export const dynamic = 'force-dynamic'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const branches = await prisma.branch.findMany({
            where: { tenantId: auth.tenantId },
            orderBy: { id: 'asc' }
        })
        return NextResponse.json(branches)
    } catch (error) {
        console.error('Error fetching branches:', error)
        return NextResponse.json({ error: 'Failed to fetch branches' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة لإضافة فرع جديد' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const { name, code, address, phone } = await request.json()

        // Enforce SaaS Plan branch limit
        const currentCount = await prisma.branch.count({ where: { tenantId: auth.tenantId } })
        if (!auth.isSuperAdmin && currentCount >= auth.tenant.maxBranches) {
            return NextResponse.json(
                {
                    error: `وصلت للحد الأقصى لعدد الفروع في باقتك الحالية (${auth.tenant.maxBranches} فروع). يرجى ترقية الباقة من صفحة الاشتراك لإضافة المزيد.`,
                    code: 'PLAN_BRANCH_LIMIT'
                },
                { status: 403 }
            )
        }

        const cleanName = name && String(name).trim() ? String(name).trim() : `الفرع ${currentCount + 1}`
        const cleanCode = (
            code ? String(code).trim() : `BR${currentCount + 1}`
        )
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
            .slice(0, 20) || `BR${currentCount + 1}`

        const existing = await prisma.branch.findFirst({
            where: {
                tenantId: auth.tenantId,
                OR: [{ name: cleanName }, { code: cleanCode }]
            }
        })
        if (existing) {
            return NextResponse.json({ error: 'اسم الفرع أو الرمز مستخدم مسبقاً داخل منشأتك' }, { status: 400 })
        }

        const refSetting = await prisma.setting.findUnique({
            where: { branchId: auth.activeBranchId }
        })

        const branch = await prisma.branch.create({
            data: {
                tenantId: auth.tenantId,
                name: cleanName,
                code: cleanCode,
                address: address?.trim() || null,
                phone: phone?.trim() || auth.tenant.phone || null
            }
        })

        await prisma.setting.create({
            data: {
                id: `branch_${branch.id}`,
                companyName: auth.tenant.name,
                vatRate: refSetting?.vatRate || 0,
                exchangeRate: refSetting?.exchangeRate || 0,
                aedExchangeRate: refSetting?.aedExchangeRate || 0,
                address: address?.trim() || auth.tenant.address || null,
                phone: phone?.trim() || auth.tenant.phone || null,
                logoUrl: auth.tenant.logoUrl || null,
                branchId: branch.id
            }
        })

        // Copy categories from active branch strictly inside this tenant, or use industry defaults
        const tenantCategories = await prisma.category.findMany({
            where: { branchId: auth.activeBranchId }
        })
        if (tenantCategories.length > 0) {
            await prisma.category.createMany({
                data: tenantCategories.map(cat => ({
                    name: cat.name,
                    sellingPricePerTonUSD: cat.sellingPricePerTonUSD || 0,
                    branchId: branch.id
                }))
            })
        } else {
            const preset = INDUSTRY_PRESETS[auth.tenant.industryType] || INDUSTRY_PRESETS.GENERAL
            await prisma.category.createMany({
                data: preset.defaultCategories.map(catName => ({
                    name: catName,
                    sellingPricePerTonUSD: 0,
                    branchId: branch.id
                }))
            })
        }

        // Provision or align the dedicated GL Bank Account for this new branch
        try {
            await ensureChartOfAccounts(auth.tenantId)
            const branchBankName = formatBranchBankName(branch.name)
            const allTenantBranches = await prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { id: 'asc' },
                select: { id: true }
            })
            const branchIndex = allTenantBranches.findIndex(b => b.id === branch.id)
            const slotCodes = ['1121', '1122', '1123']
            if (branchIndex >= 0 && branchIndex < slotCodes.length) {
                await prisma.glAccount.updateMany({
                    where: { tenantId: auth.tenantId, code: slotCodes[branchIndex] },
                    data: { name: branchBankName, bankKey: `BRANCH_${branch.id}` }
                })
            } else {
                const used112 = await prisma.glAccount.findMany({
                    where: { tenantId: auth.tenantId, code: { startsWith: '112' } },
                    select: { code: true }
                })
                const usedSet = new Set(used112.map(a => a.code))
                let nextCode = ''
                for (const c of ['1125', '1126', '1127', '1128']) {
                    if (!usedSet.has(c)) {
                        nextCode = c
                        break
                    }
                }
                if (!nextCode) {
                    let seq = 11210
                    while (usedSet.has(String(seq))) seq++
                    nextCode = String(seq)
                }
                await prisma.glAccount.create({
                    data: {
                        tenantId: auth.tenantId,
                        code: nextCode,
                        name: branchBankName,
                        nameEn: `Branch ${branchIndex + 1} Bank Account`,
                        type: 'ASSET',
                        subType: 'BANK',
                        normalSide: 'DEBIT',
                        parentCode: '1120',
                        bankKey: `BRANCH_${branch.id}`,
                        description: `الحساب البنكي التلقائي للفرع (${branch.name})`
                    }
                })
            }
        } catch (glErr) {
            console.warn('Branch GL bank sync warning:', glErr)
        }

        return NextResponse.json(branch, { status: 201 })
    } catch (error) {
        console.error('Error creating branch:', error)
        return NextResponse.json({ error: 'فشل إنشاء الفرع الجديد' }, { status: 500 })
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const { id, name, address, phone } = await request.json()
        const branchId = parseInt(String(id), 10)
        if (isNaN(branchId) || !auth.tenantBranchIds.includes(branchId)) {
            return NextResponse.json({ error: 'الفرع غير موجود داخل منشأتك' }, { status: 404 })
        }
        if (!name || !String(name).trim()) {
            return NextResponse.json({ error: 'اسم الفرع مطلوب' }, { status: 400 })
        }

        const newName = String(name).trim()
        const existingBranch = await prisma.branch.findUnique({ where: { id: branchId } })
        if (!existingBranch) {
            return NextResponse.json({ error: 'الفرع غير موجود' }, { status: 404 })
        }

        // Prevent duplicate branch name within the same tenant
        if (existingBranch.name !== newName) {
            const dup = await prisma.branch.findFirst({
                where: { tenantId: auth.tenantId, name: newName, id: { not: branchId } }
            })
            if (dup) {
                return NextResponse.json({ error: 'يوجد فرع آخر بنفس الاسم داخل منشأتك' }, { status: 400 })
            }
        }

        const oldName = existingBranch.name
        const oldBankName = formatBranchBankName(oldName)
        const newBankName = formatBranchBankName(newName)
        const allTenantBranches = await prisma.branch.findMany({
            where: { tenantId: auth.tenantId },
            orderBy: { id: 'asc' },
            select: { id: true }
        })
        const branchIdx = allTenantBranches.findIndex(b => b.id === branchId)
        const slotCode = ['1121', '1122', '1123'][branchIdx] || null

        const updated = await prisma.$transaction(async tx => {
            const br = await tx.branch.update({
                where: { id: branchId },
                data: {
                    name: newName,
                    address: address !== undefined ? address?.trim() || null : undefined,
                    phone: phone !== undefined ? phone?.trim() || null : undefined
                }
            })

            if (oldName !== newName) {
                // 1. Unify branch GL bank account name across Chart of Accounts
                const glUpdated = await tx.glAccount.updateMany({
                    where: {
                        tenantId: auth.tenantId,
                        OR: [
                            { bankKey: `BRANCH_${branchId}` },
                            ...(slotCode ? [{ code: slotCode }] : []),
                            { name: oldBankName, subType: 'BANK' }
                        ]
                    },
                    data: { name: newBankName, bankKey: `BRANCH_${branchId}` }
                })

                // 2. Unify Cost Center name across all posted/reversed JournalLines for this branch
                await tx.journalLine.updateMany({
                    where: {
                        tenantId: auth.tenantId,
                        branchId,
                        costCenter: oldName
                    },
                    data: { costCenter: newName }
                })

                // 3. Unify bank account labels across Expenses, Sales, Deposits, and Truck Trips
                await tx.expense.updateMany({
                    where: { branchId: { in: auth.tenantBranchIds }, bankName: oldBankName },
                    data: { bankName: newBankName }
                })
                await tx.sale.updateMany({
                    where: { branchId: { in: auth.tenantBranchIds }, bankRecipient: oldBankName },
                    data: { bankRecipient: newBankName }
                })
                await tx.customerDeposit.updateMany({
                    where: { branchId: { in: auth.tenantBranchIds }, recipientAccount: oldBankName },
                    data: { recipientAccount: newBankName }
                })
                await tx.truckTrip.updateMany({
                    where: { destinationBranchId: branchId, destinationName: oldName },
                    data: { destinationName: newName }
                })

                // 4. Unify combined SupplierDeposit.bankName labels (e.g. "بنك الفرع 1 — عبر بنك الخرطوم (بنكك)")
                const matchingDeposits = await tx.supplierDeposit.findMany({
                    where: {
                        branchId: { in: auth.tenantBranchIds },
                        bankName: { startsWith: oldBankName }
                    },
                    select: { id: true, bankName: true }
                })
                for (const d of matchingDeposits) {
                    if (!d.bankName) continue
                    const suffix = d.bankName.slice(oldBankName.length)
                    if (!suffix || suffix.startsWith(' ') || suffix.startsWith('—') || suffix.startsWith('-')) {
                        await tx.supplierDeposit.update({
                            where: { id: d.id },
                            data: { bankName: `${newBankName}${suffix}` }
                        })
                    }
                }

                // Avoid unused warning while tracking sync
                void glUpdated
            }

            return br
        })

        if (oldName !== newName) {
            await recordAuditLog({
                action: 'RENAME_BRANCH',
                severity: 'INFO',
                entityType: 'BRANCH',
                entityId: branchId,
                summary: `إعادة تسمية الفرع من (${oldName}) إلى (${newName}) وتوحيد الاسم في شجرة الحسابات والبنوك والقيود المحاسبية`,
                details: { oldName, newName, oldBankName, newBankName },
                auth,
                branchId
            })
        }

        return NextResponse.json(updated)
    } catch (error) {
        console.error('Error updating branch:', error)
        return NextResponse.json({ error: 'تعذر تحديث بيانات الفرع' }, { status: 500 })
    }
}
