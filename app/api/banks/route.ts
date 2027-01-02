export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { ensureChartOfAccounts } from '@/lib/accounting'
import {
    buildCompanyBanksFromBranches,
    COMMERCIAL_BANKS,
    CompanyBankOption,
    formatBranchBankName
} from '@/lib/companyBanks'

const CORE_SLOTS = ['1121', '1122', '1123', '1124', '1129']
const CORE_SLOTS_SET = new Set(CORE_SLOTS)

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        await ensureChartOfAccounts(auth.tenantId)

        const [glBanks, branches] = await Promise.all([
            prisma.glAccount.findMany({
                where: {
                    tenantId: auth.tenantId,
                    isActive: true,
                    OR: [{ subType: 'BANK' }, { code: { startsWith: '112' } }]
                },
                orderBy: { code: 'asc' },
                select: { id: true, code: true, name: true, bankKey: true }
            }),
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { id: 'asc' },
                select: { id: true, name: true, code: true }
            })
        ])

        // Keep core GL bank account names cleanly synced with this tenant's actual branches (1121..1123)
        const branchSlotCodes = ['1121', '1122', '1123']
        for (let i = 0; i < Math.min(branches.length, branchSlotCodes.length); i++) {
            const targetCode = branchSlotCodes[i]
            const expectedName = formatBranchBankName(branches[i].name)
            const glRow = glBanks.find(g => g.code === targetCode)
            if (glRow && glRow.name !== expectedName) {
                await prisma.glAccount
                    .update({
                        where: { id: glRow.id },
                        data: { name: expectedName, bankKey: `BRANCH_${branches[i].id}` }
                    })
                    .catch(() => {})
                glRow.name = expectedName
                glRow.bankKey = `BRANCH_${branches[i].id}`
            }
        }

        // Custom tenant bank accounts (1125+, excluding default 5 core slots)
        const customBanks: CompanyBankOption[] = glBanks
            .filter(acc => !CORE_SLOTS_SET.has(acc.code))
            .map(acc => ({
                key: acc.bankKey || `GL_${acc.code}`,
                name: acc.name,
                glCode: acc.code,
                isCustom: !acc.bankKey?.startsWith('BRANCH_')
            }))

        const companyBanks = buildCompanyBanksFromBranches(branches, customBanks)

        return NextResponse.json({
            companyBanks,
            commercialBanks: COMMERCIAL_BANKS
        })
    } catch (error) {
        console.error('Error loading bank accounts:', error)
        return NextResponse.json({ error: 'تعذر تحميل قائمة الحسابات البنكية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json()
        const name = String(body.name || '').trim()
        if (!name || name.length < 2) {
            return NextResponse.json({ error: 'يرجى إدخال اسم البنك / الحساب البنكي' }, { status: 400 })
        }

        await ensureChartOfAccounts(auth!.tenantId)

        // Check if already exists
        const existing = await prisma.glAccount.findFirst({
            where: {
                tenantId: auth!.tenantId,
                name: { equals: name, mode: 'insensitive' },
                OR: [{ subType: 'BANK' }, { code: { startsWith: '112' } }]
            }
        })
        if (existing) {
            return NextResponse.json({
                bank: { key: existing.bankKey || `GL_${existing.code}`, name: existing.name, glCode: existing.code, isCustom: true }
            })
        }

        // Allocate next free 112x GL account code
        const all112 = await prisma.glAccount.findMany({
            where: { tenantId: auth!.tenantId, code: { startsWith: '112' } },
            select: { code: true }
        })
        const usedCodes = new Set(all112.map(a => a.code))
        let nextCode = ''
        for (const candidate of ['1125', '1126', '1127', '1128']) {
            if (!usedCodes.has(candidate)) {
                nextCode = candidate
                break
            }
        }
        if (!nextCode) {
            let seq = 11210
            while (usedCodes.has(String(seq))) seq++
            nextCode = String(seq)
        }

        const created = await prisma.glAccount.create({
            data: {
                tenantId: auth!.tenantId,
                code: nextCode,
                name,
                nameEn: name,
                type: 'ASSET',
                subType: 'BANK',
                normalSide: 'DEBIT',
                parentCode: '1120',
                bankKey: `CUSTOM_${nextCode}`,
                description: `حساب بنكي مضاف بواسطة ${auth!.displayName || auth!.username}`
            }
        })

        return NextResponse.json(
            {
                bank: {
                    key: created.bankKey || `GL_${created.code}`,
                    name: created.name,
                    glCode: created.code,
                    isCustom: true
                }
            },
            { status: 201 }
        )
    } catch (error) {
        console.error('Error creating custom bank account:', error)
        return NextResponse.json({ error: 'تعذر إضافة الحساب البنكي الجديد' }, { status: 500 })
    }
}
