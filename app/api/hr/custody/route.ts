export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const statusParam = searchParams.get('status')

        const where: any = { tenantId: auth.tenantId }
        if (!auth.isAdmin) {
            where.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB) && auth.tenantBranchIds.includes(parsedB)) where.branchId = parsedB
        }
        if (statusParam && statusParam !== 'ALL') where.status = statusParam

        const custodies = await prisma.employeeCustody.findMany({
            where,
            include: {
                employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                branch: { select: { id: true, name: true } }
            },
            orderBy: [{ status: 'asc' }, { assignedDate: 'desc' }]
        })

        return NextResponse.json({ custodies })
    } catch (error) {
        console.error('Failed to fetch employee custodies:', error)
        return NextResponse.json({ error: 'تعذر تحميل سجل العُهد والأصول' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const json = await request.json()

        const employeeId = parseInt(String(json.employeeId), 10)
        const itemName = String(json.itemName || '').trim()
        if (isNaN(employeeId) || !itemName) return NextResponse.json({ error: 'يرجى اختيار الموظف وكتابة وصف العهدة' }, { status: 400 })

        const emp = await prisma.employee.findUnique({ where: { id: employeeId } })
        if (!emp || !auth!.tenantBranchIds.includes(emp.branchId)) {
            return NextResponse.json({ error: 'الموظف غير موجود داخل منشأتك' }, { status: 404 })
        }

        const category = ['ASSET', 'VEHICLE', 'PHONE', 'KEY', 'IMPREST', 'TOOL'].includes(json.category) ? json.category : 'ASSET'
        const estimatedValue = Math.max(0, parseFloat(String(json.estimatedValue || '0')) || 0)

        const custody = await prisma.employeeCustody.create({
            data: {
                tenantId: auth!.tenantId,
                employeeId: emp.id,
                branchId: emp.branchId,
                itemName,
                category,
                serialNumber: json.serialNumber ? String(json.serialNumber).trim() : null,
                estimatedValue,
                assignedDate: json.assignedDate ? new Date(json.assignedDate) : new Date(),
                status: 'ASSIGNED',
                notes: json.notes ? String(json.notes).trim() : null,
                assignedByName: auth?.displayName ?? 'الإدارة'
            },
            include: {
                employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                branch: { select: { id: true, name: true } }
            }
        })

        await recordAuditLog({
            action: 'HR_CUSTODY_ASSIGN',
            severity: 'INFO',
            entityType: 'EMPLOYEE_CUSTODY',
            entityId: custody.id,
            summary: `تسليم عهدة (${itemName}) للموظف (${emp.name}) بقيمة تقديرية ${estimatedValue.toLocaleString()}`,
            auth,
            branchId: emp.branchId
        })

        return NextResponse.json({ success: true, custody })
    } catch (error) {
        console.error('Failed to assign custody:', error)
        return NextResponse.json({ error: 'تعذر تسجيل العهدة' }, { status: 500 })
    }
}
