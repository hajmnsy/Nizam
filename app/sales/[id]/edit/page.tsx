'use client'

import { useParams } from 'next/navigation'
import SaleVoucherForm from '@/components/SaleVoucherForm'

export default function EditSalePage() {
    const params = useParams()
    const rawId = params?.id
    const saleId = Array.isArray(rawId) ? rawId[0] : rawId ? String(rawId) : undefined

    return <SaleVoucherForm mode="edit" saleId={saleId} />
}
