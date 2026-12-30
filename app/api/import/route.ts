export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

type ImportEntity = 'PRODUCTS' | 'CUSTOMERS' | 'SUPPLIERS' | 'EMPLOYEES'

interface PreviewRow {
    rowIndex: number
    status: 'NEW' | 'UPDATE' | 'ERROR'
    label: string
    secondary: string
    detail: string
    error?: string
    normalized: Record<string, any>
}

function toNum(v: any, fallback = 0): number {
    if (v === null || v === undefined || v === '') return fallback
    const cleaned = String(v).replace(/[,\s٬،]/g, '').trim()
    const n = parseFloat(cleaned)
    return isNaN(n) ? fallback : n
}

function toInt(v: any, fallback = 0): number {
    return Math.round(toNum(v, fallback))
}

function cleanStr(v: any): string {
    return String(v ?? '').trim()
}

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const [branches, productsCount, customersCount, suppliersCount, employeesCount] = await Promise.all([
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.product.count({ where: { branchId: { in: auth.tenantBranchIds } } }),
            prisma.customer.count({ where: { branchId: { in: auth.tenantBranchIds } } }),
            prisma.supplier.count({ where: { branchId: { in: auth.tenantBranchIds } } }),
            prisma.employee.count({ where: { branchId: { in: auth.tenantBranchIds } } })
        ])

        return NextResponse.json({
            branches,
            activeBranchId: auth.activeBranchId,
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            counts: {
                PRODUCTS: productsCount,
                CUSTOMERS: customersCount,
                SUPPLIERS: suppliersCount,
                EMPLOYEES: employeesCount
            }
        })
    } catch (error) {
        console.error('GET /api/import error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات مركز الاستيراد' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        if (!auth.isAdmin && !hasPermission(auth, 'canManageInventory') && !hasPermission(auth, 'canManagePayrollAndHr')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لاستيراد البيانات الجماعية' }, { status: 403 })
        }

        const body = await request.json()
        const entity = String(body.entity || '').toUpperCase() as ImportEntity
        const mode = String(body.mode || 'PREVIEW').toUpperCase() === 'COMMIT' ? 'COMMIT' : 'PREVIEW'
        const rawRows = Array.isArray(body.rows) ? body.rows : []

        if (!['PRODUCTS', 'CUSTOMERS', 'SUPPLIERS', 'EMPLOYEES'].includes(entity)) {
            return NextResponse.json({ error: 'نوع البيانات غير مدعوم' }, { status: 400 })
        }
        if (rawRows.length === 0) {
            return NextResponse.json({ error: 'لا توجد صفوف للفحص أو الاستيراد' }, { status: 400 })
        }
        if (rawRows.length > 500) {
            return NextResponse.json({ error: 'الحد الأقصى للدفعة الواحدة هو 500 صف' }, { status: 400 })
        }

        const requestedBranchId = body.branchId ? parseInt(String(body.branchId), 10) : auth.activeBranchId
        const targetBranchId =
            !isNaN(requestedBranchId) && isBranchInTenant(auth, requestedBranchId)
                ? requestedBranchId
                : auth.activeBranchId

        const targetBranch = await prisma.branch.findUnique({
            where: { id: targetBranchId },
            select: { id: true, name: true }
        })

        const previewRows: PreviewRow[] = []

        if (entity === 'PRODUCTS') {
            const existing = await prisma.product.findMany({
                where: { branchId: targetBranchId },
                select: { id: true, sku: true, name: true }
            })
            const bySku = new Map<string, number>()
            const byName = new Map<string, number>()
            for (const p of existing) {
                if (p.sku) bySku.set(p.sku.trim().toLowerCase(), p.id)
                byName.set(p.name.trim().toLowerCase(), p.id)
            }

            for (let i = 0; i < rawRows.length; i++) {
                const r = rawRows[i] || {}
                const name = cleanStr(r.name)
                const sku = cleanStr(r.sku) || null
                const categoryName = cleanStr(r.categoryName) || 'عام'
                const quantity = Math.max(0, toInt(r.quantity, 0))
                const minStock = Math.max(0, toInt(r.minStock, 5))
                const price = Math.max(0, Math.round(toNum(r.price, 0)))
                const purchasePriceUSD = Math.max(0, toNum(r.purchasePriceUSD, 0))
                const weightPerUnit = Math.max(0, toNum(r.weightPerUnit, 0)) || null

                if (!name) {
                    previewRows.push({
                        rowIndex: i + 1,
                        status: 'ERROR',
                        label: '(بدون اسم)',
                        secondary: categoryName,
                        detail: '-',
                        error: 'اسم الصنف مطلوب',
                        normalized: {}
                    })
                    continue
                }
                if (price <= 0) {
                    previewRows.push({
                        rowIndex: i + 1,
                        status: 'ERROR',
                        label: name,
                        secondary: categoryName,
                        detail: `كمية: ${quantity}`,
                        error: 'سعر البيع يجب أن يكون أكبر من صفر',
                        normalized: {}
                    })
                    continue
                }

                const matchId = (sku && bySku.get(sku.toLowerCase())) || byName.get(name.toLowerCase()) || null
                previewRows.push({
                    rowIndex: i + 1,
                    status: matchId ? 'UPDATE' : 'NEW',
                    label: name,
                    secondary: `${categoryName}${sku ? ` • ${sku}` : ''}`,
                    detail: `كمية ${quantity} | سعر ${price.toLocaleString()}`,
                    normalized: { existingId: matchId, name, sku, categoryName, quantity, minStock, price, purchasePriceUSD, weightPerUnit }
                })
            }
        } else if (entity === 'CUSTOMERS') {
            const existing = await prisma.customer.findMany({
                where: { branchId: targetBranchId },
                select: { id: true, name: true, phone: true }
            })
            const byName = new Map<string, number>()
            for (const c of existing) byName.set(c.name.trim().toLowerCase(), c.id)

            for (let i = 0; i < rawRows.length; i++) {
                const r = rawRows[i] || {}
                const name = cleanStr(r.name)
                const phone = cleanStr(r.phone) || null
                const company = cleanStr(r.company) || null
                const address = cleanStr(r.address) || null
                const creditLimit = Math.max(0, Math.round(toNum(r.creditLimit, 0)))
                const notes = cleanStr(r.notes) || null

                if (!name) {
                    previewRows.push({
                        rowIndex: i + 1,
                        status: 'ERROR',
                        label: '(بدون اسم)',
                        secondary: phone || '-',
                        detail: '-',
                        error: 'اسم العميل مطلوب',
                        normalized: {}
                    })
                    continue
                }

                const matchId = byName.get(name.toLowerCase()) || null
                previewRows.push({
                    rowIndex: i + 1,
                    status: matchId ? 'UPDATE' : 'NEW',
                    label: name,
                    secondary: company || phone || 'عميل مباشر',
                    detail: creditLimit > 0 ? `سقف ائتماني: ${creditLimit.toLocaleString()}` : 'بدون سقف ائتماني',
                    normalized: { existingId: matchId, name, phone, company, address, creditLimit, notes }
                })
            }
        } else if (entity === 'SUPPLIERS') {
            const existing = await prisma.supplier.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true }
            })
            const byName = new Map<string, number>()
            for (const s of existing) byName.set(s.name.trim().toLowerCase(), s.id)

            for (let i = 0; i < rawRows.length; i++) {
                const r = rawRows[i] || {}
                const name = cleanStr(r.name)
                const phone = cleanStr(r.phone) || null
                const company = cleanStr(r.company) || null
                const address = cleanStr(r.address) || null
                const notes = cleanStr(r.notes) || null

                if (!name) {
                    previewRows.push({
                        rowIndex: i + 1,
                        status: 'ERROR',
                        label: '(بدون اسم)',
                        secondary: phone || '-',
                        detail: '-',
                        error: 'اسم المورد مطلوب',
                        normalized: {}
                    })
                    continue
                }

                const matchId = byName.get(name.toLowerCase()) || null
                previewRows.push({
                    rowIndex: i + 1,
                    status: matchId ? 'UPDATE' : 'NEW',
                    label: name,
                    secondary: company || 'مصنع / مورد',
                    detail: phone || address || '-',
                    normalized: { existingId: matchId, name, phone, company, address, notes }
                })
            }
        } else if (entity === 'EMPLOYEES') {
            const existing = await prisma.employee.findMany({
                where: { branchId: targetBranchId },
                select: { id: true, name: true, employeeCode: true }
            })
            const byCode = new Map<string, number>()
            const byName = new Map<string, number>()
            for (const e of existing) {
                if (e.employeeCode) byCode.set(e.employeeCode.trim().toLowerCase(), e.id)
                byName.set(e.name.trim().toLowerCase(), e.id)
            }

            for (let i = 0; i < rawRows.length; i++) {
                const r = rawRows[i] || {}
                const name = cleanStr(r.name)
                const employeeCode = cleanStr(r.employeeCode) || null
                const jobTitle = cleanStr(r.jobTitle) || 'موظف'
                const department = cleanStr(r.department) || 'عام'
                const phone = cleanStr(r.phone) || null
                const monthlySalaryUSD = Math.max(0, toNum(r.monthlySalaryUSD, 0))
                const monthlySalary = Math.max(0, Math.round(toNum(r.monthlySalary, 0)))

                if (!name) {
                    previewRows.push({
                        rowIndex: i + 1,
                        status: 'ERROR',
                        label: '(بدون اسم)',
                        secondary: department,
                        detail: '-',
                        error: 'اسم الموظف مطلوب',
                        normalized: {}
                    })
                    continue
                }

                const matchId = (employeeCode && byCode.get(employeeCode.toLowerCase())) || byName.get(name.toLowerCase()) || null
                previewRows.push({
                    rowIndex: i + 1,
                    status: matchId ? 'UPDATE' : 'NEW',
                    label: name,
                    secondary: `${jobTitle} • ${department}`,
                    detail:
                        monthlySalaryUSD > 0
                            ? `$${monthlySalaryUSD.toLocaleString()} USD / شهر`
                            : `${monthlySalary.toLocaleString()} محلي / شهر`,
                    normalized: { existingId: matchId, name, employeeCode, jobTitle, department, phone, monthlySalaryUSD, monthlySalary }
                })
            }
        }

        const newRows = previewRows.filter(r => r.status === 'NEW')
        const updateRows = previewRows.filter(r => r.status === 'UPDATE')
        const errorRows = previewRows.filter(r => r.status === 'ERROR')

        if (mode === 'PREVIEW') {
            return NextResponse.json({
                mode: 'PREVIEW',
                entity,
                branchName: targetBranch?.name || '',
                summary: {
                    total: previewRows.length,
                    validCount: newRows.length + updateRows.length,
                    newCount: newRows.length,
                    updateCount: updateRows.length,
                    errorCount: errorRows.length
                },
                previewRows
            })
        }

        // COMMIT valid rows inside a transaction
        const validRows = [...newRows, ...updateRows]
        if (validRows.length === 0) {
            return NextResponse.json({ error: 'لا توجد صفوف صالحة للاستيراد — يرجى تصحيح الأخطاء أولاً' }, { status: 400 })
        }

        let createdCount = 0
        let updatedCount = 0

        await prisma.$transaction(async tx => {
            if (entity === 'PRODUCTS') {
                const cats = await tx.category.findMany({
                    where: { branchId: targetBranchId },
                    select: { id: true, name: true }
                })
                const catMap = new Map(cats.map(c => [c.name.trim().toLowerCase(), c.id]))

                for (const row of validRows) {
                    const n = row.normalized
                    let catId = catMap.get(String(n.categoryName).toLowerCase())
                    if (!catId) {
                        const createdCat = await tx.category.create({
                            data: { name: n.categoryName, branchId: targetBranchId }
                        })
                        catId = createdCat.id
                        catMap.set(String(n.categoryName).toLowerCase(), catId)
                    }

                    if (n.existingId) {
                        await tx.product.update({
                            where: { id: n.existingId },
                            data: {
                                quantity: n.quantity,
                                minStock: n.minStock,
                                price: n.price,
                                ...(n.purchasePriceUSD > 0 ? { purchasePriceUSD: n.purchasePriceUSD } : {}),
                                ...(n.sku ? { sku: n.sku } : {}),
                                categoryId: catId
                            }
                        })
                        updatedCount++
                    } else {
                        await tx.product.create({
                            data: {
                                name: n.name,
                                sku: n.sku,
                                quantity: n.quantity,
                                minStock: n.minStock,
                                price: n.price,
                                purchasePriceUSD: n.purchasePriceUSD,
                                weightPerUnit: n.weightPerUnit,
                                categoryId: catId,
                                branchId: targetBranchId
                            }
                        })
                        createdCount++
                    }
                }
            } else if (entity === 'CUSTOMERS') {
                for (const row of validRows) {
                    const n = row.normalized
                    if (n.existingId) {
                        await tx.customer.update({
                            where: { id: n.existingId },
                            data: {
                                ...(n.phone ? { phone: n.phone } : {}),
                                ...(n.company ? { company: n.company } : {}),
                                ...(n.address ? { address: n.address } : {}),
                                ...(n.creditLimit > 0 ? { creditLimit: n.creditLimit } : {}),
                                ...(n.notes ? { notes: n.notes } : {})
                            }
                        })
                        updatedCount++
                    } else {
                        await tx.customer.create({
                            data: {
                                name: n.name,
                                phone: n.phone,
                                company: n.company,
                                address: n.address,
                                creditLimit: n.creditLimit,
                                notes: n.notes,
                                branchId: targetBranchId
                            }
                        })
                        createdCount++
                    }
                }
            } else if (entity === 'SUPPLIERS') {
                for (const row of validRows) {
                    const n = row.normalized
                    if (n.existingId) {
                        await tx.supplier.update({
                            where: { id: n.existingId },
                            data: {
                                ...(n.phone ? { phone: n.phone } : {}),
                                ...(n.company ? { company: n.company } : {}),
                                ...(n.address ? { address: n.address } : {}),
                                ...(n.notes ? { notes: n.notes } : {})
                            }
                        })
                        updatedCount++
                    } else {
                        await tx.supplier.create({
                            data: {
                                name: n.name,
                                phone: n.phone,
                                company: n.company,
                                address: n.address,
                                notes: n.notes,
                                branchId: targetBranchId
                            }
                        })
                        createdCount++
                    }
                }
            } else if (entity === 'EMPLOYEES') {
                for (const row of validRows) {
                    const n = row.normalized
                    if (n.existingId) {
                        await tx.employee.update({
                            where: { id: n.existingId },
                            data: {
                                jobTitle: n.jobTitle,
                                department: n.department,
                                ...(n.phone ? { phone: n.phone } : {}),
                                ...(n.monthlySalaryUSD > 0 ? { monthlySalaryUSD: n.monthlySalaryUSD } : {}),
                                ...(n.monthlySalary > 0 ? { monthlySalary: n.monthlySalary } : {})
                            }
                        })
                        updatedCount++
                    } else {
                        await tx.employee.create({
                            data: {
                                name: n.name,
                                employeeCode: n.employeeCode,
                                jobTitle: n.jobTitle,
                                department: n.department,
                                phone: n.phone,
                                monthlySalaryUSD: n.monthlySalaryUSD,
                                monthlySalary: n.monthlySalary,
                                branchId: targetBranchId
                            }
                        })
                        createdCount++
                    }
                }
            }

            const entityArabic: Record<ImportEntity, string> = {
                PRODUCTS: 'الأصناف والمخزون',
                CUSTOMERS: 'العملاء والسقوف الائتمانية',
                SUPPLIERS: 'الموردين والمصانع',
                EMPLOYEES: 'الموظفين والرواتب'
            }

            await tx.auditLog.create({
                data: {
                    action: 'DATA_BULK_IMPORTED',
                    severity: 'INFO',
                    entityType: entity,
                    entityId: String(targetBranchId),
                    summary: `استيراد بيانات جماعي (${entityArabic[entity]}) إلى ${targetBranch?.name || 'الفرع'}: إضافة ${createdCount} وتحديث ${updatedCount} (تجاهل ${errorRows.length} أخطاء)`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: targetBranchId
                }
            })
        })

        return NextResponse.json({
            success: true,
            entity,
            createdCount,
            updatedCount,
            skippedCount: errorRows.length,
            totalProcessed: createdCount + updatedCount
        })
    } catch (error: any) {
        console.error('POST /api/import error:', error)
        return NextResponse.json({ error: error?.message || 'فشل استيراد البيانات الجماعية' }, { status: 500 })
    }
}
