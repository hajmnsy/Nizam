'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    ArrowLeft,
    Plus,
    Trash2,
    Search,
    FileText,
    Calendar,
    User,
    UserPlus,
    X,
    Check,
    AlertTriangle,
    Wifi,
    WifiOff,
    UploadCloud,
    Printer,
    CheckCircle,
    Save,
    RotateCcw,
    Wallet,
    Banknote,
    Landmark,
    ShieldAlert,
    ShieldCheck,
    Loader2,
    Eye
} from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
    cacheCatalogData,
    getCachedCatalog,
    enqueueOfflineSale,
    getOfflineSalesQueue
} from '@/lib/offlineStorage'
import { computeDynamicPricing } from '@/lib/costing'
import { searchSteelProducts } from '@/lib/steelSearch'
import {
    COMPANY_BANKS,
    SUPPLIER_TRANSFER_VALUE,
    getDefaultCompanyBankForBranch
} from '@/lib/companyBanks'

interface Category {
    id: number
    name: string
    sellingPricePerTonUSD?: number
}

interface Product {
    id: number
    sku?: string | null
    name: string
    price: number
    purchasePriceUSD: number
    quantity: number
    weightPerUnit: number
    type?: string | null
    thickness?: number | null
    width?: number | null
    length?: number | null
    transportCostUSD?: number | null
    categoryId: number
    branchId?: number
    branch?: { id: number; name: string; code: string }
    category?: Category
}

interface InvoiceRow {
    rowId: number
    productId: number | null
    sku?: string | null
    name: string
    searchQuery: string
    price: number
    purchasePriceUSD: number
    transportCostUSD: number
    weightPerUnit: number
    thickness?: number | null
    quantity: number
    deliveredQuantity?: number
    dispatchBranchId: number
}

interface BankTransferRow {
    id: number
    bankName: string
    bankRef: string
    amount: string
    sender: string
    recipient: string
    destinationType: 'COMPANY' | 'SUPPLIER'
    supplierId: string
    userTouchedBank?: boolean
}

interface CashAccountOption {
    id: number
    name: string
    branchId: number | null
    currentBalance?: number
}

export interface SaleVoucherFormProps {
    mode: 'create' | 'edit'
    saleId?: string
}

function getTodaySudanStr(dateInput?: string | Date | null) {
    const baseMs = dateInput ? new Date(dateInput).getTime() : Date.now()
    const validMs = Number.isFinite(baseMs) ? baseMs : Date.now()
    const sudan = new Date(validMs + 2 * 60 * 60 * 1000)
    return sudan.toISOString().split('T')[0]
}

function createEmptyRow(defaultBranchId: number, seedOffset = 0): InvoiceRow {
    return {
        rowId: Date.now() + Math.floor(Math.random() * 100000) + seedOffset,
        productId: null,
        sku: null,
        name: '',
        searchQuery: '',
        price: 0,
        purchasePriceUSD: 0,
        transportCostUSD: 15,
        weightPerUnit: 0,
        thickness: null,
        quantity: 1,
        deliveredQuantity: 0,
        dispatchBranchId: defaultBranchId
    }
}

function createEmptyBankRow(defaultBankName = 'بنك السوق', seedOffset = 0): BankTransferRow {
    return {
        id: Date.now() + Math.floor(Math.random() * 100000) + seedOffset,
        bankName: defaultBankName,
        bankRef: '',
        amount: '',
        sender: '',
        recipient: '',
        destinationType: 'COMPANY',
        supplierId: '',
        userTouchedBank: false
    }
}

function normalizeClientRef(val: string) {
    const arabic = '٠١٢٣٤٥٦٧٨٩'
    const eastern = '۰۱۲۳۴۵۶۷۸۹'
    let out = val || ''
    for (let i = 0; i < 10; i++) {
        out = out.replace(new RegExp(arabic[i], 'g'), String(i)).replace(new RegExp(eastern[i], 'g'), String(i))
    }
    const digitsOnly = out.replace(/\D/g, '')
    if (digitsOnly.length >= 5) return digitsOnly.slice(-5)
    if (digitsOnly.length >= 3) return digitsOnly
    const alnum = out.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    return alnum.length >= 5 ? alnum.slice(-5) : alnum
}

export default function SaleVoucherForm({ mode, saleId }: SaleVoucherFormProps) {
    const router = useRouter()
    const isEditMode = mode === 'edit' && Boolean(saleId)

    // Edit Mode Loading & Metadata
    const [loadingEdit, setLoadingEdit] = useState<boolean>(isEditMode)
    const [editLoadError, setEditLoadError] = useState<string | null>(null)
    const [editMeta, setEditMeta] = useState<{
        invoiceNumber: number | null
        originalStatus: string
        originalBranchId: number | null
        originalCustomerId: string
        originalBalanceAmount: number
    } | null>(null)

    // Catalog, Pricing Policy & Permissions
    const [products, setProducts] = useState<Product[]>([])
    const [allBranchProducts, setAllBranchProducts] = useState<Product[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [registeredCustomers, setRegisteredCustomers] = useState<any[]>([])
    const [registeredSuppliers, setRegisteredSuppliers] = useState<any[]>([])
    const [cashAccounts, setCashAccounts] = useState<CashAccountOption[]>([])
    const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>('')
    const [activeBranchId, setActiveBranchId] = useState<number>(1)
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [aedExchangeRate, setAedExchangeRate] = useState<number>(0)
    const [targetProfitMargin, setTargetProfitMargin] = useState<number>(15)
    const [minProfitMargin, setMinProfitMargin] = useState<number>(10)
    const [isAdminUser, setIsAdminUser] = useState<boolean>(false)
    const [canSellBelowCost, setCanSellBelowCost] = useState<boolean>(false)
    const [canViewCosts, setCanViewCosts] = useState<boolean>(false)
    const [confirmBelowCost, setConfirmBelowCost] = useState<boolean>(false)

    // Invoice Header State
    const [createdAt, setCreatedAt] = useState<string>(getTodaySudanStr())
    const [customer, setCustomer] = useState<string>('')
    const [selectedCustomerId, setSelectedCustomerId] = useState<string>('')
    const [customerMenuOpen, setCustomerMenuOpen] = useState<boolean>(false)
    const customerDropdownRef = useRef<HTMLDivElement>(null)
    const [currency, setCurrency] = useState<'SDG' | 'USD' | 'AED'>('SDG')
    const [currencyRate, setCurrencyRate] = useState<string>('1')
    const [inputInForeign, setInputInForeign] = useState<boolean>(false)
    const [fxPriceStrings, setFxPriceStrings] = useState<Record<number, string>>({})
    const [fxDiscountInput, setFxDiscountInput] = useState<string>('')
    const [fxCashInput, setFxCashInput] = useState<string>('')
    const [fxBalanceInput, setFxBalanceInput] = useState<string>('')
    const [fxBankAmounts, setFxBankAmounts] = useState<Record<number, string>>({})
    const [invoiceNotes, setInvoiceNotes] = useState<string>('')

    // Inline Quick-Add Customer Modal
    const [showNewCustomerModal, setShowNewCustomerModal] = useState<boolean>(false)
    const [newCustName, setNewCustName] = useState<string>('')
    const [newCustPhone, setNewCustPhone] = useState<string>('')
    const [newCustCompany, setNewCustCompany] = useState<string>('')
    const [newCustAddress, setNewCustAddress] = useState<string>('')
    const [creatingCustomer, setCreatingCustomer] = useState<boolean>(false)

    // Invoice Items Table State (starts with 3 ready rows in create mode)
    const [rows, setRows] = useState<InvoiceRow[]>([
        createEmptyRow(4, 1),
        createEmptyRow(4, 2),
        createEmptyRow(4, 3)
    ])
    const [openRowDropdownId, setOpenRowDropdownId] = useState<number | null>(null)
    const [dropdownCoords, setDropdownCoords] = useState<{
        top: number
        left: number
        width: number
        openUpward: boolean
    } | null>(null)
    const [highlightedOptionIdx, setHighlightedOptionIdx] = useState<number>(0)
    const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
    const priceInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
    const searchInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

    // Payment & Summary State
    const [discount, setDiscount] = useState<string>('')
    const [cashInput, setCashInput] = useState<string>('')
    const [balanceDeductInput, setBalanceDeductInput] = useState<string>('')
    const [creditPricingMode, setCreditPricingMode] = useState<
        'FIXED' | 'FLOATING_USD' | 'FLOATING_AED' | 'FLOATING_ITEM_PRICE'
    >('FIXED')
    const [bankTransfers, setBankTransfers] = useState<BankTransferRow[]>([
        createEmptyBankRow('بنك السوق', 1)
    ])
    const [receiptChecks, setReceiptChecks] = useState<
        Record<
            number,
            {
                checking?: boolean
                validFormat?: boolean
                isDuplicate?: boolean
                intraDuplicate?: boolean
                usedOnDifferentDay?: boolean
                previousDayReceipt?: any
                normalizedRef?: string
                receiptDate?: string
                existingReceipt?: any
            }
        >
    >({})
    const [serverDuplicateError, setServerDuplicateError] = useState<any | null>(null)

    // Submission & Offline State
    const [saving, setSaving] = useState<boolean>(false)
    const [savingMode, setSavingMode] = useState<'SAVE' | 'PRINT' | 'QUOTATION' | null>(null)
    const [isOnline, setIsOnline] = useState<boolean>(true)
    const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0)
    const [offlineSavedSale, setOfflineSavedSale] = useState<any | null>(null)
    const [showOfflineSuccessModal, setShowOfflineSuccessModal] = useState<boolean>(false)
    const [approvalPrompt, setApprovalPrompt] = useState<{
        type: 'CREDIT_LIMIT_OVERRIDE' | 'BELOW_MIN_MARGIN_SALE'
        title: string
        details: string
        payload: any
        submitType: 'SAVE' | 'PRINT' | 'QUOTATION'
        canAdminOverride: boolean
    } | null>(null)
    const [approvalNote, setApprovalNote] = useState('')
    const [sendingApproval, setSendingApproval] = useState(false)

    // Resolve default bank for the invoice's issuing branch (Market -> بنك السوق, Alghabat -> بنك الغابات, Alishlaq -> بنك المنطقة)
    const defaultBranchBank = useMemo(() => {
        const targetBranchId = editMeta?.originalBranchId || activeBranchId
        const branchObj = branches.find(b => b.id === targetBranchId) || null
        return getDefaultCompanyBankForBranch(branchObj)
    }, [branches, activeBranchId, editMeta?.originalBranchId])

    const companyBankNamesSet = useMemo(
        () => new Set(COMPANY_BANKS.map(b => b.name)),
        []
    )

    // Hydrate an existing sale object into form state (used on edit load & edit reset)
    const populateFromExistingSale = useCallback(
        (saleData: any, resolvedBranchList: any[]) => {
            const saleBranchId = saleData.branchId || activeBranchId
            const saleBranchObj =
                saleData.branch ||
                resolvedBranchList.find((b: any) => b.id === saleBranchId) ||
                null
            const branchBankDefault = getDefaultCompanyBankForBranch(saleBranchObj)

            setEditMeta({
                invoiceNumber: saleData.invoiceNumber ?? null,
                originalStatus: saleData.status || 'PAID',
                originalBranchId: saleBranchId,
                originalCustomerId: saleData.customerId ? String(saleData.customerId) : '',
                originalBalanceAmount: Math.max(0, Math.round(Number(saleData.balanceAmount || 0)))
            })
            setActiveBranchId(saleBranchId)
            setCreatedAt(getTodaySudanStr(saleData.createdAt))
            setCustomer(saleData.customer || '')
            setSelectedCustomerId(saleData.customerId ? String(saleData.customerId) : '')

            const cur = String(saleData.currency || 'SDG').toUpperCase()
            const normalizedCur: 'SDG' | 'USD' | 'AED' =
                cur === 'USD' ? 'USD' : cur === 'AED' ? 'AED' : 'SDG'
            setCurrency(normalizedCur)
            setCurrencyRate(
                normalizedCur === 'SDG'
                    ? '1'
                    : String(
                          saleData.currencyRate ||
                              (normalizedCur === 'USD'
                                  ? saleData.saleExchangeRate || 1
                                  : saleData.saleAedRate || 1)
                      )
            )
            setInvoiceNotes(saleData.deliveryNotes || '')
            setDiscount(saleData.discount > 0 ? String(Math.round(saleData.discount)) : '')
            setCreditPricingMode(
                (saleData.creditPricingMode as any) || 'FIXED'
            )

            // Payment channels
            const rawCash = Math.max(0, Math.round(Number(saleData.cashAmount || 0)))
            const rawBal = Math.max(0, Math.round(Number(saleData.balanceAmount || 0)))
            const rawBank = Math.max(0, Math.round(Number(saleData.bankAmount || 0)))

            setCashInput(
                rawCash > 0
                    ? String(rawCash)
                    : saleData.paymentMethod === 'CASH' && saleData.paidAmount > 0
                    ? String(Math.round(saleData.paidAmount))
                    : ''
            )
            setBalanceDeductInput(
                rawBal > 0
                    ? String(rawBal)
                    : saleData.paymentMethod === 'CUSTOMER_BALANCE' && saleData.paidAmount > 0
                    ? String(Math.round(saleData.paidAmount))
                    : ''
            )

            // Parse bank transfers
            let parsedBankRows: BankTransferRow[] = []
            if (saleData.bankTransfers) {
                try {
                    const arr =
                        typeof saleData.bankTransfers === 'string'
                            ? JSON.parse(saleData.bankTransfers)
                            : saleData.bankTransfers
                    if (Array.isArray(arr) && arr.length > 0) {
                        parsedBankRows = arr.map((t: any, idx: number) => {
                            const isSup =
                                t.destinationType === 'SUPPLIER' || Boolean(t.supplierId)
                            return {
                                id: Date.now() + idx + 100,
                                bankName: t.bank || t.bankName || branchBankDefault,
                                bankRef: t.ref || t.bankRef || '',
                                amount:
                                    t.amount !== undefined && t.amount !== null && Number(t.amount) > 0
                                        ? String(Math.round(Number(t.amount)))
                                        : '',
                                sender: t.sender || '',
                                recipient: t.recipient || '',
                                destinationType: isSup ? 'SUPPLIER' : 'COMPANY',
                                supplierId: t.supplierId ? String(t.supplierId) : '',
                                userTouchedBank: true
                            }
                        })
                    }
                } catch {}
            }
            if (parsedBankRows.length === 0) {
                const fallbackBankAmt =
                    rawBank > 0
                        ? rawBank
                        : saleData.paymentMethod === 'BANK' && saleData.paidAmount > 0
                        ? Math.round(saleData.paidAmount)
                        : 0
                if (fallbackBankAmt > 0 || saleData.bankRef) {
                    parsedBankRows = [
                        {
                            id: Date.now() + 101,
                            bankName: saleData.bankName || branchBankDefault,
                            bankRef: saleData.bankRef || '',
                            amount: fallbackBankAmt > 0 ? String(fallbackBankAmt) : '',
                            sender: saleData.bankSender || '',
                            recipient: saleData.bankRecipient || '',
                            destinationType: 'COMPANY',
                            supplierId: '',
                            userTouchedBank: true
                        }
                    ]
                } else {
                    parsedBankRows = [createEmptyBankRow(branchBankDefault, 1)]
                }
            }
            setBankTransfers(parsedBankRows)

            // Populate invoice items + 1 empty row for quick additions
            const mappedRows: InvoiceRow[] = Array.isArray(saleData.items)
                ? saleData.items.map((it: any, idx: number) => ({
                      rowId: Date.now() + idx + 500,
                      productId: it.productId,
                      sku: it.product?.sku ?? null,
                      name: it.product?.name || `صنف #${it.productId}`,
                      searchQuery: it.product?.name || `صنف #${it.productId}`,
                      price: Math.round(Number(it.price || 0)),
                      purchasePriceUSD: Number(it.unitCostUSD ?? it.product?.purchasePriceUSD ?? 0),
                      transportCostUSD: Number(it.transportCostUSD ?? it.product?.transportCostUSD ?? 15),
                      weightPerUnit: Number(it.product?.weightPerUnit || 0),
                      thickness: it.product?.thickness ?? null,
                      quantity: Number(it.quantity || 1),
                      deliveredQuantity: Number(it.deliveredQuantity || 0),
                      dispatchBranchId:
                          it.dispatchBranchId || saleData.dispatchBranchId || saleBranchId
                  }))
                : []
            mappedRows.push(createEmptyRow(saleBranchId, mappedRows.length + 1))
            setRows(mappedRows)
        },
        [activeBranchId]
    )

    // Initial Data Load
    useEffect(() => {
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
        setOfflineQueueCount(getOfflineSalesQueue().length)

        const handleOnline = () => setIsOnline(true)
        const handleOffline = () => setIsOnline(false)
        const handleQueue = () => setOfflineQueueCount(getOfflineSalesQueue().length)

        window.addEventListener('online', handleOnline)
        window.addEventListener('offline', handleOffline)
        window.addEventListener('jawda_offline_queue_updated', handleQueue)

        const fetches: Promise<any>[] = [
            fetch('/api/products', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/products?allBranches=true', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/settings', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/customers', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/treasury/accounts', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
        ]

        if (isEditMode && saleId) {
            fetches.push(
                fetch(`/api/sales/${saleId}`, { cache: 'no-store' })
                    .then(async r => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => null) }))
                    .catch(() => ({ ok: false, status: 500, data: null }))
            )
        }

        Promise.all(fetches)
            .then(
                ([
                    productsData,
                    crossBranchData,
                    rateData,
                    settingsData,
                    branchesData,
                    customersData,
                    suppliersData,
                    userData,
                    accountsData,
                    editSaleRes
                ]) => {
                    if (Array.isArray(suppliersData)) setRegisteredSuppliers(suppliersData)
                    if (Array.isArray(crossBranchData)) setAllBranchProducts(crossBranchData)

                    if (Array.isArray(productsData) && productsData.length > 0) {
                        setProducts(productsData)
                        cacheCatalogData({
                            products: productsData,
                            categories: [],
                            customers: Array.isArray(customersData) ? customersData : [],
                            branches: Array.isArray(branchesData) ? branchesData : [],
                            exchangeRate: rateData?.rate || 0
                        })
                    } else {
                        const cached = getCachedCatalog()
                        if (cached.products.length > 0) setProducts(cached.products)
                    }

                    const resolvedBranches = Array.isArray(branchesData)
                        ? branchesData
                        : getCachedCatalog().branches || []
                    if (resolvedBranches.length > 0) setBranches(resolvedBranches)

                    if (Array.isArray(customersData)) setRegisteredCustomers(customersData)
                    else {
                        const cached = getCachedCatalog()
                        if (cached.customers.length > 0) setRegisteredCustomers(cached.customers)
                    }

                    if (userData) {
                        const isAdmin = String(userData.role || '').toUpperCase() === 'ADMIN'
                        setIsAdminUser(isAdmin)
                        setCanSellBelowCost(isAdmin || Boolean(userData.permissions?.canSellBelowCost))
                        setCanViewCosts(isAdmin || Boolean(userData.permissions?.canViewCostsAndProfit))
                    }

                    // Manager's auto-pricing margin policy (default 15% target, 10% hidden floor)
                    if (settingsData && !settingsData.error) {
                        const tMargin =
                            Number(settingsData.targetNetProfitMargin) > 0
                                ? Number(settingsData.targetNetProfitMargin)
                                : 15
                        const mMargin =
                            settingsData.minProfitMargin !== undefined &&
                            settingsData.minProfitMargin !== null &&
                            Number.isFinite(Number(settingsData.minProfitMargin))
                                ? Number(settingsData.minProfitMargin)
                                : 10
                        setTargetProfitMargin(tMargin)
                        setMinProfitMargin(Math.min(tMargin, Math.max(0, mMargin)))
                    }

                    const getCookie = (name: string) => {
                        if (typeof document === 'undefined') return null
                        const value = `; ${document.cookie}`
                        const parts = value.split(`; ${name}=`)
                        if (parts.length === 2) return parts.pop()?.split(';').shift()
                        return null
                    }

                    const activeBranchCookie = getCookie('active_branch_id')
                    let currentBranchId = 4
                    if (activeBranchCookie && !isNaN(parseInt(activeBranchCookie, 10))) {
                        currentBranchId = parseInt(activeBranchCookie, 10)
                    } else if (userData?.branchId) {
                        currentBranchId = userData.branchId
                    } else if (resolvedBranches.length > 0) {
                        currentBranchId = resolvedBranches[0].id
                    }

                    if (rateData?.rate > 0) {
                        setExchangeRate(rateData.rate)
                    } else {
                        const cached = getCachedCatalog()
                        if (cached.exchangeRate > 0) setExchangeRate(cached.exchangeRate)
                    }
                    if (rateData?.aedRate > 0) {
                        setAedExchangeRate(rateData.aedRate)
                    }

                    const cashList: CashAccountOption[] = Array.isArray(accountsData?.accounts)
                        ? accountsData.accounts
                              .filter((a: any) => a.type === 'CASH' && a.isActive !== false)
                              .map((a: any) => ({
                                  id: a.id,
                                  name: a.name,
                                  branchId: a.branchId ?? null,
                                  currentBalance: a.currentBalance
                              }))
                        : []

                    if (isEditMode && editSaleRes) {
                        if (!editSaleRes.ok || !editSaleRes.data) {
                            setEditLoadError(
                                editSaleRes.data?.error || 'تعذر تحميل بيانات الفاتورة المطلوبة للتعديل.'
                            )
                            setLoadingEdit(false)
                        } else {
                            const saleData = editSaleRes.data
                            const saleBranchId = saleData.branchId || currentBranchId
                            populateFromExistingSale(saleData, resolvedBranches)
                            if (cashList.length > 0) {
                                setCashAccounts(cashList)
                                const preferred =
                                    cashList.find(c => c.branchId === saleBranchId) || cashList[0]
                                if (preferred) setSelectedCashAccountId(String(preferred.id))
                            } else if (resolvedBranches.length > 0) {
                                const fallbackCash = resolvedBranches.map((b: any) => ({
                                    id: b.id,
                                    name: `خزنة الكاش — ${b.name}`,
                                    branchId: b.id
                                }))
                                setCashAccounts(fallbackCash)
                                setSelectedCashAccountId(String(saleBranchId))
                            }
                            setLoadingEdit(false)
                        }
                    } else {
                        setActiveBranchId(currentBranchId)
                        setRows(prev =>
                            prev.map(r => (r.productId ? r : { ...r, dispatchBranchId: currentBranchId }))
                        )
                        const activeBranchObj =
                            resolvedBranches.find((b: any) => b.id === currentBranchId) || null
                        const initBank = getDefaultCompanyBankForBranch(activeBranchObj)
                        setBankTransfers(prev =>
                            prev.map(r =>
                                r.userTouchedBank || r.bankRef || r.amount
                                    ? r
                                    : { ...r, bankName: initBank }
                            )
                        )

                        if (cashList.length > 0) {
                            setCashAccounts(cashList)
                            const preferred =
                                cashList.find(c => c.branchId === currentBranchId) || cashList[0]
                            if (preferred) setSelectedCashAccountId(String(preferred.id))
                        } else if (resolvedBranches.length > 0) {
                            const fallbackCash = resolvedBranches.map((b: any) => ({
                                id: b.id,
                                name: `خزنة الكاش — ${b.name}`,
                                branchId: b.id
                            }))
                            setCashAccounts(fallbackCash)
                            setSelectedCashAccountId(String(currentBranchId))
                        }
                    }
                }
            )
            .catch(() => {
                const cached = getCachedCatalog()
                if (cached.products.length > 0) setProducts(cached.products)
                if (cached.customers.length > 0) setRegisteredCustomers(cached.customers)
                if (cached.branches.length > 0) setBranches(cached.branches)
                if (cached.exchangeRate > 0) setExchangeRate(cached.exchangeRate)
                if (isEditMode) {
                    setEditLoadError('تعذر الاتصال بالخادم لتحميل الفاتورة.')
                    setLoadingEdit(false)
                }
            })

        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
            window.removeEventListener('jawda_offline_queue_updated', handleQueue)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isEditMode, saleId])

    // Position floating product picker directly beneath (or above) the active row input
    const updateDropdownPosition = useCallback((rowId: number) => {
        const el = searchInputRefs.current[rowId]
        if (!el) return
        const rect = el.getBoundingClientRect()
        const spaceBelow = window.innerHeight - rect.bottom
        const openUpward = spaceBelow < 250 && rect.top > 260
        const width = Math.min(Math.max(rect.width, 380), Math.max(320, rect.right - 12))
        const left = Math.max(12, rect.right - width)
        setDropdownCoords({
            top: openUpward ? rect.top - 4 : rect.bottom + 4,
            left,
            width,
            openUpward
        })
    }, [])

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
                setCustomerMenuOpen(false)
            }
            const target = e.target as HTMLElement
            if (!target.closest('[data-product-picker="true"]') && !target.closest('[data-product-dropdown="true"]')) {
                setOpenRowDropdownId(null)
            }
        }
        function handleWindowResizeOrScroll() {
            if (openRowDropdownId !== null) {
                updateDropdownPosition(openRowDropdownId)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        window.addEventListener('resize', handleWindowResizeOrScroll)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            window.removeEventListener('resize', handleWindowResizeOrScroll)
        }
    }, [openRowDropdownId, updateDropdownPosition])

    const activePricingUsdRate = useMemo(() => {
        if (currency === 'USD') {
            const manual = parseFloat(currencyRate)
            if (Number.isFinite(manual) && manual > 0) return manual
        }
        return exchangeRate
    }, [currency, currencyRate, exchangeRate])

    const effectiveCurrencyRateNum = useMemo(() => {
        if (currency === 'SDG') return 1
        const r = parseFloat(currencyRate)
        if (Number.isFinite(r) && r > 0) return r
        if (currency === 'USD' && exchangeRate > 0) return exchangeRate
        if (currency === 'AED' && aedExchangeRate > 0) return aedExchangeRate
        return 0
    }, [currency, currencyRate, exchangeRate, aedExchangeRate])

    const isForeignCurrency = currency !== 'SDG' && effectiveCurrencyRateNum > 0
    const useForeignInputs = isForeignCurrency && inputInForeign

    const sdgToFxStr = useCallback(
        (sdgVal: number, rateOverride?: number) => {
            const r = rateOverride && rateOverride > 0 ? rateOverride : effectiveCurrencyRateNum
            if (!r || r <= 0 || !sdgVal) return ''
            return String(Number((sdgVal / r).toFixed(2)))
        },
        [effectiveCurrencyRateNum]
    )

    const syncForeignBuffersFromSDG = useCallback(
        (rate: number) => {
            if (!rate || rate <= 0) return
            const nextPrices: Record<number, string> = {}
            rows.forEach(row => {
                if (row.productId && row.price > 0) {
                    nextPrices[row.rowId] = String(Number((row.price / rate).toFixed(2)))
                }
            })
            setFxPriceStrings(nextPrices)
            const dVal = parseFloat(discount) || 0
            setFxDiscountInput(dVal > 0 ? String(Number((dVal / rate).toFixed(2))) : '')
            const cVal = parseFloat(cashInput) || 0
            setFxCashInput(cVal > 0 ? String(Number((cVal / rate).toFixed(2))) : '')
            const bVal = parseFloat(balanceDeductInput) || 0
            setFxBalanceInput(bVal > 0 ? String(Number((bVal / rate).toFixed(2))) : '')
            const nextBanks: Record<number, string> = {}
            bankTransfers.forEach(tr => {
                const amt = parseFloat(tr.amount) || 0
                if (amt > 0) nextBanks[tr.id] = String(Number((amt / rate).toFixed(2)))
            })
            setFxBankAmounts(nextBanks)
        },
        [rows, discount, cashInput, balanceDeductInput, bankTransfers]
    )

    const formatForeignAmount = useCallback(
        (sdgVal: number) => {
            if (!isForeignCurrency || effectiveCurrencyRateNum <= 0) return ''
            const conv = sdgVal / effectiveCurrencyRateNum
            const numStr = conv.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            })
            return currency === 'USD' ? `$${numStr}` : `${numStr} د.إ`
        },
        [isForeignCurrency, effectiveCurrencyRateNum, currency]
    )

    const handleCurrencyChange = (nextCur: 'SDG' | 'USD' | 'AED') => {
        setCurrency(nextCur)
        if (nextCur === 'SDG') {
            setCurrencyRate('1')
            setInputInForeign(false)
            setFxPriceStrings({})
            setFxDiscountInput('')
            setFxCashInput('')
            setFxBalanceInput('')
            setFxBankAmounts({})
        } else if (nextCur === 'USD') {
            const r = exchangeRate > 0 ? exchangeRate : 0
            setCurrencyRate(r > 0 ? String(r) : '')
            setInputInForeign(true)
            if (r > 0) syncForeignBuffersFromSDG(r)
        } else if (nextCur === 'AED') {
            const r = aedExchangeRate > 0 ? aedExchangeRate : 0
            setCurrencyRate(r > 0 ? String(r) : '')
            setInputInForeign(true)
            if (r > 0) syncForeignBuffersFromSDG(r)
        }
    }

    const toggleInputInForeign = () => {
        if (!isForeignCurrency) return
        if (!inputInForeign) {
            syncForeignBuffersFromSDG(effectiveCurrencyRateNum)
            setInputInForeign(true)
        } else {
            setInputInForeign(false)
        }
    }

    const handleCurrencyRateChange = (val: string) => {
        setCurrencyRate(val)
        const nextRate = parseFloat(val)
        if (inputInForeign && Number.isFinite(nextRate) && nextRate > 0) {
            // Recompute SDG totals cleanly from any foreign-entered amounts
            setRows(prev =>
                prev.map(r => {
                    const fxStr = fxPriceStrings[r.rowId]
                    if (r.productId && fxStr !== undefined && fxStr !== '') {
                        return { ...r, price: Math.max(0, Math.round((parseFloat(fxStr) || 0) * nextRate)) }
                    }
                    return r
                })
            )
            if (fxDiscountInput !== '') {
                setDiscount(String(Math.max(0, Math.round((parseFloat(fxDiscountInput) || 0) * nextRate))))
            }
            if (fxCashInput !== '') {
                setCashInput(String(Math.max(0, Math.round((parseFloat(fxCashInput) || 0) * nextRate))))
            }
            if (fxBalanceInput !== '') {
                setBalanceDeductInput(String(Math.max(0, Math.round((parseFloat(fxBalanceInput) || 0) * nextRate))))
            }
            setBankTransfers(prev =>
                prev.map(tr => {
                    const fxAmt = fxBankAmounts[tr.id]
                    if (fxAmt !== undefined && fxAmt !== '') {
                        return { ...tr, amount: String(Math.max(0, Math.round((parseFloat(fxAmt) || 0) * nextRate))) }
                    }
                    return tr
                })
            )
        }
    }

    const getProductBranchStocks = useCallback(
        (product: { sku?: string | null; name: string }) => {
            if (!allBranchProducts.length || !branches.length) return []
            return branches.map(b => {
                const match = allBranchProducts.find(
                    ap =>
                        ap.branchId === b.id &&
                        ((product.sku && ap.sku === product.sku) || ap.name === product.name)
                )
                return {
                    branchId: b.id,
                    branchName: b.name,
                    shortName: String(b.name || '').replace('فرع ', ''),
                    quantity: match ? Number(match.quantity || 0) : 0
                }
            })
        },
        [allBranchProducts, branches]
    )

    const getAvailableStockForRow = (row: InvoiceRow): number => {
        if (!row.productId) return 0
        const branchStocks = getProductBranchStocks({ sku: row.sku, name: row.name })
        const match = branchStocks.find(bs => bs.branchId === row.dispatchBranchId)
        if (match !== undefined) return match.quantity
        const orig = products.find(p => p.id === row.productId)
        return row.dispatchBranchId === activeBranchId ? Number(orig?.quantity || 0) : 0
    }

    const getAutoPriceForProduct = useCallback(
        (prod: Product) => {
            const p = computeDynamicPricing(
                prod,
                activePricingUsdRate,
                targetProfitMargin,
                minProfitMargin
            )
            return p.suggestedSellingPriceSDG
        },
        [activePricingUsdRate, targetProfitMargin, minProfitMargin]
    )

    const activeDropdownRow = useMemo(
        () => (openRowDropdownId !== null ? rows.find(r => r.rowId === openRowDropdownId) || null : null),
        [openRowDropdownId, rows]
    )
    const activeDropdownMatches = useMemo(() => {
        if (!activeDropdownRow) return []
        return searchSteelProducts(products, activeDropdownRow.searchQuery, 18)
    }, [activeDropdownRow, products])

    const openRowPicker = (rowId: number) => {
        setOpenRowDropdownId(rowId)
        setHighlightedOptionIdx(0)
        updateDropdownPosition(rowId)
    }

    const selectProductForRow = (rowId: number, product: Product) => {
        const currentRow = rows.find(r => r.rowId === rowId)
        let chosenBranchId = currentRow?.dispatchBranchId || activeBranchId
        const branchStocks = getProductBranchStocks(product)
        const stockInChosen =
            branchStocks.find(bs => bs.branchId === chosenBranchId)?.quantity ?? product.quantity
        if (stockInChosen <= 0 && branchStocks.length > 0) {
            const bestAlt = [...branchStocks].sort((a, b) => b.quantity - a.quantity)[0]
            if (bestAlt && bestAlt.quantity > 0) {
                chosenBranchId = bestAlt.branchId
            }
        }

        const autoPrice = getAutoPriceForProduct(product)
        if (useForeignInputs && effectiveCurrencyRateNum > 0) {
            setFxPriceStrings(prev => ({
                ...prev,
                [rowId]: String(Number((autoPrice / effectiveCurrencyRateNum).toFixed(2)))
            }))
        }

        setRows(prev => {
            const updated = prev.map(r =>
                r.rowId === rowId
                    ? {
                          ...r,
                          productId: product.id,
                          sku: product.sku ?? null,
                          name: product.name,
                          searchQuery: product.name,
                          price: autoPrice,
                          purchasePriceUSD: Number(product.purchasePriceUSD || 0),
                          transportCostUSD: Number(product.transportCostUSD ?? 15),
                          weightPerUnit: Number(product.weightPerUnit || 0),
                          thickness: product.thickness ?? null,
                          quantity: r.quantity > 0 ? r.quantity : 1,
                          dispatchBranchId: chosenBranchId
                      }
                    : r
            )
            const last = updated[updated.length - 1]
            if (last && last.productId !== null) {
                return [...updated, createEmptyRow(activeBranchId, updated.length + 1)]
            }
            return updated
        })

        setOpenRowDropdownId(null)
        setHighlightedOptionIdx(0)
        setTimeout(() => {
            qtyInputRefs.current[rowId]?.focus()
            qtyInputRefs.current[rowId]?.select()
        }, 25)
    }

    const updateRowField = (rowId: number, patch: Partial<InvoiceRow>) => {
        setRows(prev => prev.map(r => (r.rowId === rowId ? { ...r, ...patch } : r)))
    }

    const addNewRow = () => {
        const fresh = createEmptyRow(activeBranchId, rows.length + 1)
        setRows(prev => [...prev, fresh])
        setTimeout(() => {
            searchInputRefs.current[fresh.rowId]?.focus()
        }, 30)
    }

    const removeRow = (rowId: number) => {
        setRows(prev => {
            const remaining = prev.filter(r => r.rowId !== rowId)
            if (remaining.length === 0) return [createEmptyRow(activeBranchId, 1)]
            return remaining
        })
    }

    // Valid filled items & Totals
    const validItems = useMemo(
        () => rows.filter(r => r.productId !== null && r.quantity > 0),
        [rows]
    )
    const totalUnits = useMemo(
        () => validItems.reduce((s, r) => s + (r.quantity || 0), 0),
        [validItems]
    )
    const subtotal = useMemo(
        () => validItems.reduce((s, r) => s + Math.round((r.price || 0) * (r.quantity || 0)), 0),
        [validItems]
    )
    const discountNum = Math.max(0, Math.round(parseFloat(discount) || 0))
    const finalTotal = Math.max(0, subtotal - discountNum)

    // Customer lookup & live balances
    const selectedCustomer = useMemo(() => {
        if (!selectedCustomerId) return null
        return registeredCustomers.find(c => String(c.id) === String(selectedCustomerId)) || null
    }, [registeredCustomers, selectedCustomerId])

    const filteredCustomers = useMemo(() => {
        const q = customer.trim().toLowerCase()
        if (!q) return registeredCustomers.slice(0, 10)
        return registeredCustomers
            .filter(
                c =>
                    String(c.name || '').toLowerCase().includes(q) ||
                    (c.phone && String(c.phone).includes(q)) ||
                    (c.company && String(c.company).toLowerCase().includes(q))
            )
            .slice(0, 12)
    }, [registeredCustomers, customer])

    // In edit mode, add back the balance slice already committed to THIS invoice so user can freely keep or adjust it!
    const liveCustomerCreditBalance = Math.max(
        0,
        Math.round(Number(selectedCustomer?.remainingBalance || 0))
    )
    const refundableOriginalBalance =
        isEditMode &&
        editMeta &&
        selectedCustomerId &&
        editMeta.originalCustomerId === String(selectedCustomerId)
            ? editMeta.originalBalanceAmount
            : 0
    const availableCustomerBalance = liveCustomerCreditBalance + refundableOriginalBalance

    const customerDebtAmount =
        selectedCustomer && Number(selectedCustomer.remainingBalance || 0) < 0
            ? Math.abs(Math.round(Number(selectedCustomer.remainingBalance)))
            : 0

    useEffect(() => {
        if (!loadingEdit && availableCustomerBalance <= 0 && balanceDeductInput) {
            setBalanceDeductInput('')
        }
    }, [loadingEdit, availableCustomerBalance, balanceDeductInput])

    // Live Debounced Same-Day Last-5-Digits Bank Receipt Verification (with excludeSaleId in edit mode!)
    useEffect(() => {
        const seenCounts = new Map<string, number>()
        bankTransfers.forEach(t => {
            const norm = normalizeClientRef(t.bankRef)
            if (norm.length >= 3) {
                seenCounts.set(norm, (seenCounts.get(norm) || 0) + 1)
            }
        })

        const timers: ReturnType<typeof setTimeout>[] = []

        bankTransfers.forEach(t => {
            const norm = normalizeClientRef(t.bankRef)
            if (!norm || norm.length < 3) {
                setReceiptChecks(prev => {
                    if (!prev[t.id]) return prev
                    const copy = { ...prev }
                    delete copy[t.id]
                    return copy
                })
                return
            }

            if ((seenCounts.get(norm) || 0) > 1) {
                setReceiptChecks(prev => ({
                    ...prev,
                    [t.id]: {
                        checking: false,
                        validFormat: true,
                        isDuplicate: true,
                        intraDuplicate: true,
                        normalizedRef: norm
                    }
                }))
                return
            }

            if (!isOnline) return

            setReceiptChecks(prev => ({
                ...prev,
                [t.id]: { ...prev[t.id], checking: true, intraDuplicate: false, normalizedRef: norm }
            }))

            const timer = setTimeout(async () => {
                try {
                    const excludeParam =
                        isEditMode && saleId ? `&excludeSaleId=${encodeURIComponent(saleId)}` : ''
                    const res = await fetch(
                        `/api/bank-receipts/check?ref=${encodeURIComponent(t.bankRef)}&date=${encodeURIComponent(createdAt)}${excludeParam}`,
                        { cache: 'no-store' }
                    )
                    if (res.ok) {
                        const data = await res.json()
                        setReceiptChecks(prev => ({
                            ...prev,
                            [t.id]: {
                                checking: false,
                                validFormat: data.validFormat,
                                isDuplicate: data.isDuplicate,
                                intraDuplicate: false,
                                usedOnDifferentDay: data.usedOnDifferentDay,
                                previousDayReceipt: data.previousDayReceipt,
                                normalizedRef: data.normalizedRef,
                                receiptDate: data.receiptDate,
                                existingReceipt: data.existingReceipt
                            }
                        }))
                    }
                } catch {
                    setReceiptChecks(prev => ({ ...prev, [t.id]: { checking: false } }))
                }
            }, 250)

            timers.push(timer)
        })

        return () => timers.forEach(clearTimeout)
    }, [bankTransfers, isOnline, createdAt, isEditMode, saleId])

    const hasBlockingDuplicateReceipt = useMemo(
        () =>
            bankTransfers.some(t => {
                const st = receiptChecks[t.id]
                return Boolean(st?.isDuplicate || st?.intraDuplicate)
            }),
        [bankTransfers, receiptChecks]
    )

    // Payment Calculations
    const cashAmountNum = Math.max(0, Math.round(parseFloat(cashInput) || 0))
    const balanceAmountNum = Math.min(
        availableCustomerBalance,
        Math.max(0, Math.round(parseFloat(balanceDeductInput) || 0))
    )
    const bankAmountNum = useMemo(
        () =>
            Math.round(
                bankTransfers.reduce((sum, t) => sum + Math.max(0, parseFloat(t.amount) || 0), 0)
            ),
        [bankTransfers]
    )
    const effectivePaidAmount = cashAmountNum + bankAmountNum + balanceAmountNum
    const remainingAmount = Math.max(0, finalTotal - effectivePaidAmount)
    const overpaymentSurplus = finalTotal > 0 ? Math.max(0, effectivePaidAmount - finalTotal) : 0

    const computedPaymentMethod = useMemo<
        'CASH' | 'BANK' | 'CUSTOMER_BALANCE' | 'MULTIPLE' | 'CREDIT'
    >(() => {
        const activeChannels =
            (cashAmountNum > 0 ? 1 : 0) +
            (bankAmountNum > 0 ? 1 : 0) +
            (balanceAmountNum > 0 ? 1 : 0)
        if (activeChannels >= 2) return 'MULTIPLE'
        if (balanceAmountNum > 0) return 'CUSTOMER_BALANCE'
        if (bankAmountNum > 0) return 'BANK'
        if (cashAmountNum > 0) return 'CASH'
        return 'CREDIT'
    }, [cashAmountNum, bankAmountNum, balanceAmountNum])

    const applyQuickPayment = (preset: 'CASH' | 'BANK' | 'CREDIT' | 'BALANCE') => {
        setServerDuplicateError(null)
        if (preset === 'CASH') {
            setCashInput(finalTotal > 0 ? String(finalTotal) : '')
            setFxCashInput(useForeignInputs ? sdgToFxStr(finalTotal) : '')
            setBalanceDeductInput('')
            setFxBalanceInput('')
            setBankTransfers([createEmptyBankRow(defaultBranchBank, 1)])
            setFxBankAmounts({})
        } else if (preset === 'BANK') {
            setCashInput('')
            setFxCashInput('')
            setBalanceDeductInput('')
            setFxBalanceInput('')
            const newRowId = bankTransfers[0]?.id ?? Date.now() + 1
            setBankTransfers(prev => {
                if (prev.length === 0) {
                    return [
                        {
                            ...createEmptyBankRow(defaultBranchBank, 1),
                            id: newRowId,
                            amount: finalTotal > 0 ? String(finalTotal) : ''
                        }
                    ]
                }
                const first = prev[0]
                return [{ ...first, amount: finalTotal > 0 ? String(finalTotal) : '' }]
            })
            setFxBankAmounts(
                useForeignInputs && finalTotal > 0 ? { [newRowId]: sdgToFxStr(finalTotal) } : {}
            )
        } else if (preset === 'CREDIT') {
            setCashInput('')
            setFxCashInput('')
            setBalanceDeductInput('')
            setFxBalanceInput('')
            setBankTransfers([createEmptyBankRow(defaultBranchBank, 1)])
            setFxBankAmounts({})
        } else if (preset === 'BALANCE' && availableCustomerBalance > 0) {
            const deduct = Math.min(finalTotal, availableCustomerBalance)
            setBalanceDeductInput(deduct > 0 ? String(deduct) : '')
            setFxBalanceInput(useForeignInputs ? sdgToFxStr(deduct) : '')
            setCashInput('')
            setFxCashInput('')
            setBankTransfers([createEmptyBankRow(defaultBranchBank, 1)])
            setFxBankAmounts({})
        }
    }

    const addBankRow = () => {
        const prefill = remainingAmount > 0 ? String(remainingAmount) : ''
        const fresh = { ...createEmptyBankRow(defaultBranchBank, bankTransfers.length + 1), amount: prefill }
        setBankTransfers(prev => [...prev, fresh])
        if (useForeignInputs && remainingAmount > 0) {
            setFxBankAmounts(prev => ({ ...prev, [fresh.id]: sdgToFxStr(remainingAmount) }))
        }
    }

    const removeBankRow = (id: number) => {
        setBankTransfers(prev => {
            const next = prev.filter(r => r.id !== id)
            return next.length === 0 ? [createEmptyBankRow(defaultBranchBank, 1)] : next
        })
    }

    const updateBankRow = (id: number, patch: Partial<BankTransferRow>) => {
        setBankTransfers(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
    }

    // Hidden Flexibility / Minimum Profit-Margin Guard
    const belowFloorMap = useMemo(() => {
        const map = new Map<
            number,
            {
                rowId: number
                productName: string
                netUnitPrice: number
                minAllowedPriceSDG: number
                diffPerUnitSDG: number
                totalDiffSDG: number
            }
        >()
        if (activePricingUsdRate <= 0 || validItems.length === 0) return map
        const discountRatio = subtotal > 0 && discountNum > 0 ? Math.min(1, discountNum / subtotal) : 0
        for (const item of validItems) {
            const origProd = products.find(p => p.id === item.productId)
            const pricing = computeDynamicPricing(
                origProd || item,
                activePricingUsdRate,
                targetProfitMargin,
                minProfitMargin
            )
            if (!pricing.hasValidCost || pricing.minAllowedPriceSDG <= 0) continue
            const netUnitPrice = Math.round((item.price || 0) * (1 - discountRatio))
            if (netUnitPrice < pricing.minAllowedPriceSDG - 1) {
                const diffPerUnitSDG = pricing.minAllowedPriceSDG - netUnitPrice
                map.set(item.rowId, {
                    rowId: item.rowId,
                    productName: item.name,
                    netUnitPrice,
                    minAllowedPriceSDG: pricing.minAllowedPriceSDG,
                    diffPerUnitSDG,
                    totalDiffSDG: diffPerUnitSDG * (item.quantity || 1)
                })
            }
        }
        return map
    }, [validItems, products, discountNum, subtotal, activePricingUsdRate, targetProfitMargin, minProfitMargin])

    const belowFloorList = useMemo(() => Array.from(belowFloorMap.values()), [belowFloorMap])
    const totalBelowFloorDiff = useMemo(
        () => belowFloorList.reduce((sum, x) => sum + x.totalDiffSDG, 0),
        [belowFloorList]
    )
    const hasBelowFloorBlock = belowFloorList.length > 0 && (!canSellBelowCost || !confirmBelowCost)

    useEffect(() => {
        if (belowFloorList.length === 0 && confirmBelowCost) {
            setConfirmBelowCost(false)
        }
    }, [belowFloorList.length, confirmBelowCost])

    // Reset Voucher (Create Mode) or Reload Original (Edit Mode)
    const handleResetVoucher = async (askConfirm = true) => {
        if (isEditMode && saleId) {
            if (askConfirm && !confirm('هل تريد التراجع عن جميع التعديلات وإعادة تحميل البيانات الأصلية للفاتورة؟')) {
                return
            }
            setLoadingEdit(true)
            try {
                const res = await fetch(`/api/sales/${saleId}`, { cache: 'no-store' })
                if (res.ok) {
                    const data = await res.json()
                    populateFromExistingSale(data, branches)
                    setReceiptChecks({})
                    setServerDuplicateError(null)
                    setConfirmBelowCost(false)
                }
            } finally {
                setLoadingEdit(false)
            }
            return
        }

        if (askConfirm && validItems.length > 0) {
            if (!confirm('هل تريد تفريغ الفاتورة الحالية وبدء فاتورة جديدة؟')) return
        }
        setCreatedAt(getTodaySudanStr())
        setCustomer('')
        setSelectedCustomerId('')
        setCurrency('SDG')
        setCurrencyRate('1')
        setInputInForeign(false)
        setFxPriceStrings({})
        setFxDiscountInput('')
        setFxCashInput('')
        setFxBalanceInput('')
        setFxBankAmounts({})
        setInvoiceNotes('')
        setRows([
            createEmptyRow(activeBranchId, 1),
            createEmptyRow(activeBranchId, 2),
            createEmptyRow(activeBranchId, 3)
        ])
        setDiscount('')
        setCashInput('')
        setBalanceDeductInput('')
        setCreditPricingMode('FIXED')
        setBankTransfers([createEmptyBankRow(defaultBranchBank, 1)])
        setReceiptChecks({})
        setServerDuplicateError(null)
        setConfirmBelowCost(false)
    }

    // Inline Quick-Add Customer
    const handleCreateQuickCustomer = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newCustName.trim()) {
            alert('يرجى إدخال اسم الزبون')
            return
        }
        setCreatingCustomer(true)
        try {
            const res = await fetch('/api/customers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newCustName.trim(),
                    phone: newCustPhone.trim() || null,
                    company: newCustCompany.trim() || null,
                    address: newCustAddress.trim() || null
                })
            })
            const data = await res.json()
            if (res.ok && data?.id) {
                const enriched = { ...data, remainingBalance: Number(data.remainingBalance || 0) }
                setRegisteredCustomers(prev => [enriched, ...prev])
                setSelectedCustomerId(String(enriched.id))
                setCustomer(enriched.name)
                setShowNewCustomerModal(false)
                setNewCustName('')
                setNewCustPhone('')
                setNewCustCompany('')
                setNewCustAddress('')
            } else {
                alert(data?.error || 'تعذر إضافة الزبون')
            }
        } catch {
            alert('تعذر الاتصال بالخادم لإضافة الزبون')
        } finally {
            setCreatingCustomer(false)
        }
    }

    // Submit Invoice (Create POST or Edit PUT)
    const handleSubmit = async (submitType: 'SAVE' | 'PRINT' | 'QUOTATION') => {
        if (validItems.length === 0) {
            alert('الرجاء إضافة صنف واحد على الأقل في جدول الفاتورة')
            return
        }

        const isQuotation = submitType === 'QUOTATION'

        if (!isQuotation && hasBlockingDuplicateReceipt) {
            alert('يوجد رقم إشعار بنكي مكرر بنفس اليوم — يرجى مراجعة جدول السدادات البنكية أولاً.')
            return
        }

        if (!isQuotation && belowFloorList.length > 0 && !canSellBelowCost) {
            const activeFloorPayload = {
                customer: customer.trim() || 'عميل نقدي',
                customerId: selectedCustomerId ? parseInt(selectedCustomerId, 10) : null,
                items: validItems.map(it => ({
                    productId: it.productId,
                    sku: it.sku,
                    name: it.name,
                    price: it.price,
                    quantity: it.quantity,
                    deliveredQuantity: it.deliveredQuantity || 0,
                    dispatchBranchId: it.dispatchBranchId
                })),
                status: remainingAmount > 0 ? 'CREDIT' : 'PAID',
                deliveryStatus: 'PENDING',
                discount: discountNum,
                paidAmount: effectivePaidAmount,
                paymentMethod: computedPaymentMethod,
                cashAmount: cashAmountNum,
                bankAmount: bankAmountNum,
                chequeAmount: 0,
                balanceAmount: balanceAmountNum,
                currency,
                currencyRate: currency === 'SDG' ? 1 : effectiveCurrencyRateNum || 1,
                creditPricingMode: remainingAmount > 0 ? creditPricingMode : 'FIXED',
                saleExchangeRate: activePricingUsdRate > 0 ? activePricingUsdRate : parseFloat(currencyRate) || 1,
                saleAedRate: aedExchangeRate > 0 ? aedExchangeRate : currency === 'AED' ? parseFloat(currencyRate) || 0 : 0,
                deliveryNotes: invoiceNotes.trim() || null,
                createdAt,
                dispatchBranchId: validItems[0]?.dispatchBranchId || activeBranchId
            }
            setApprovalPrompt({
                type: 'BELOW_MIN_MARGIN_SALE',
                title: `اعتماد بيع أقل من الحد الأدنى للربح — ${activeFloorPayload.customer}`,
                details: `يوجد (${belowFloorList.length}) صنف بسعر صافي أقل من الحد الأدنى المسموح. يمكنك تعديل السعر أو إرسال الفاتورة فوراً لمركز اعتمادات المدير العام لإصدارها بضغطة واحدة.`,
                payload: activeFloorPayload,
                submitType,
                canAdminOverride: false
            })
            setApprovalNote('')
            return
        }

        if (!isQuotation && belowFloorList.length > 0 && canSellBelowCost) {
            if (!confirmBelowCost) {
                const ok = confirm(
                    `تنبيه: يوجد ${belowFloorList.length} صنف بسعر أقل من الحد المطلوب.\nهل تؤكد الموافقة كمدير على اعتماد الفاتورة وتوثيقها في سجل الرقابة؟`
                )
                if (!ok) return
                setConfirmBelowCost(true)
            }
        }

        const nonEmptyBankRows = bankTransfers.filter(
            t => (parseFloat(t.amount) || 0) > 0 || t.bankRef.trim() !== ''
        )
        if (!isQuotation && nonEmptyBankRows.length > 0) {
            const missingSup = nonEmptyBankRows.find(
                t => t.destinationType === 'SUPPLIER' && !t.supplierId
            )
            if (missingSup) {
                alert('اخترت «حساب مورد (تحويل مباشر)» في أحد السطور — يرجى اختيار اسم المورد المستفيد أولاً.')
                return
            }
        }

        const activeTransfers = !isQuotation
            ? nonEmptyBankRows.map(t => {
                  const isSup = t.destinationType === 'SUPPLIER' && Boolean(t.supplierId)
                  const supObj = isSup
                      ? registeredSuppliers.find(s => String(s.id) === String(t.supplierId))
                      : null
                  const resolvedBank = isSup
                      ? `تحويل لمورد: ${supObj?.name || 'مورد'}`
                      : t.bankName || defaultBranchBank
                  return {
                      bank: resolvedBank,
                      ref: t.bankRef.trim(),
                      amount: Math.max(0, Math.round(parseFloat(t.amount) || 0)),
                      sender: t.sender.trim(),
                      recipient: supObj?.name || t.recipient.trim(),
                      destinationType: isSup ? 'SUPPLIER' : 'COMPANY',
                      supplierId: isSup ? parseInt(String(t.supplierId), 10) : null,
                      supplierName: supObj?.name || null
                  }
              })
            : []

        let finalBankName: string | null = null
        let finalBankRef: string | null = null
        const finalBankSender = activeTransfers.find(t => t.sender)?.sender || null
        const finalBankRecipient = activeTransfers.find(t => t.recipient)?.recipient || null

        if (activeTransfers.length === 1) {
            finalBankName = activeTransfers[0].bank
            finalBankRef = activeTransfers[0].ref || null
        } else if (activeTransfers.length > 1) {
            const names = Array.from(
                new Set(activeTransfers.map(t => t.bank.replace(/\s*\(.*?\)/g, '')))
            )
            finalBankName = `${names.join(' + ')} (${activeTransfers.length} إشعارات)`
            finalBankRef = activeTransfers
                .map(t => `${t.bank}: ${t.ref || 'بدون إشعار'} [${t.amount.toLocaleString()} ج.س]`)
                .join(' | ')
        }

        const finalStatus: 'PAID' | 'CREDIT' | 'QUOTATION' = isQuotation
            ? 'QUOTATION'
            : remainingAmount > 0
            ? 'CREDIT'
            : 'PAID'

        const submitPayload = {
            customer: customer.trim() || (isQuotation ? 'عرض سعر' : 'عميل نقدي'),
            customerId: selectedCustomerId ? parseInt(selectedCustomerId, 10) : null,
            items: validItems.map(it => ({
                productId: it.productId,
                sku: it.sku,
                name: it.name,
                price: it.price,
                quantity: it.quantity,
                deliveredQuantity: it.deliveredQuantity || 0,
                dispatchBranchId: it.dispatchBranchId
            })),
            status: finalStatus,
            deliveryStatus: 'PENDING',
            discount: discountNum,
            paidAmount: isQuotation ? 0 : effectivePaidAmount,
            paymentMethod: isQuotation ? 'CASH' : computedPaymentMethod,
            cashAmount: isQuotation ? 0 : cashAmountNum,
            bankAmount: isQuotation ? 0 : bankAmountNum,
            chequeAmount: 0,
            balanceAmount: isQuotation ? 0 : balanceAmountNum,
            currency,
            currencyRate: currency === 'SDG' ? 1 : effectiveCurrencyRateNum || 1,
            creditPricingMode: finalStatus === 'CREDIT' ? creditPricingMode : 'FIXED',
            saleExchangeRate:
                activePricingUsdRate > 0 ? activePricingUsdRate : parseFloat(currencyRate) || 1,
            saleAedRate:
                aedExchangeRate > 0
                    ? aedExchangeRate
                    : currency === 'AED'
                    ? parseFloat(currencyRate) || 0
                    : 0,
            bankName: finalBankName,
            bankRef: finalBankRef,
            bankTransfers: JSON.stringify(activeTransfers),
            bankSender: finalBankSender,
            bankRecipient: finalBankRecipient,
            deliveryNotes: invoiceNotes.trim() || null,
            createdAt,
            dispatchBranchId: validItems[0]?.dispatchBranchId || activeBranchId,
            confirmBelowCost: belowFloorList.length > 0 && canSellBelowCost
        }

        const handleOfflineSave = () => {
            const queued = enqueueOfflineSale(submitPayload)
            setOfflineSavedSale(queued)
            setShowOfflineSuccessModal(true)
            setProducts(prev =>
                prev.map(p => {
                    const matched = validItems.filter(v => v.productId === p.id)
                    if (matched.length === 0) return p
                    const qtySum = matched.reduce((s, m) => s + m.quantity, 0)
                    return { ...p, quantity: Math.max(0, p.quantity - qtySum) }
                })
            )
            handleResetVoucher(false)
            setOfflineQueueCount(getOfflineSalesQueue().length)
        }

        setSaving(true)
        setSavingMode(submitType)
        setServerDuplicateError(null)

        if (!isEditMode && typeof navigator !== 'undefined' && !navigator.onLine) {
            handleOfflineSave()
            setSaving(false)
            setSavingMode(null)
            return
        }

        try {
            const endpoint = isEditMode ? `/api/sales/${saleId}` : '/api/sales'
            const httpMethod = isEditMode ? 'PUT' : 'POST'
            const res = await fetch(endpoint, {
                method: httpMethod,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submitPayload)
            })
            const data = await res.json()
            if (res.ok) {
                const targetId = isEditMode ? saleId : data.id
                const targetUrl =
                    submitType === 'PRINT' ? `/sales/${targetId}?print=1` : `/sales/${targetId}`
                router.push(targetUrl)
                router.refresh()
            } else {
                if (res.status === 409 && data.duplicateDetails) {
                    setServerDuplicateError(data)
                    alert(
                        `${data.error || 'حدث خطأ أثناء حفظ الفاتورة'}${data.details ? `\n${data.details}` : ''}`
                    )
                } else if (
                    !isEditMode &&
                    (data.code === 'CREDIT_LIMIT_EXCEEDED' || data.code === 'BELOW_COST_FORBIDDEN')
                ) {
                    setApprovalPrompt({
                        type:
                            data.code === 'CREDIT_LIMIT_EXCEEDED'
                                ? 'CREDIT_LIMIT_OVERRIDE'
                                : 'BELOW_MIN_MARGIN_SALE',
                        title:
                            data.code === 'CREDIT_LIMIT_EXCEEDED'
                                ? `طلب تجاوز سقف الائتمان — ${submitPayload.customer}`
                                : `طلب اعتماد سعر أقل من الحد — ${submitPayload.customer}`,
                        details: `${data.error || ''}${data.details ? `\n${data.details}` : ''}`,
                        payload: submitPayload,
                        submitType,
                        canAdminOverride: isAdminUser
                    })
                    setApprovalNote('')
                } else {
                    alert(
                        `${data.error || 'حدث خطأ أثناء حفظ الفاتورة'}${data.details ? `\n${data.details}` : ''}`
                    )
                }
            }
        } catch {
            if (!isEditMode) {
                handleOfflineSave()
            } else {
                alert('تعذر الاتصال بالخادم لحفظ التعديلات.')
            }
        } finally {
            setSaving(false)
            setSavingMode(null)
        }
    }

    // Keyboard shortcut F9 -> Save & Print A4
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'F9') {
                e.preventDefault()
                if (
                    validItems.length > 0 &&
                    !saving &&
                    !hasBlockingDuplicateReceipt &&
                    !hasBelowFloorBlock
                ) {
                    handleSubmit('PRINT')
                }
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    })

    if (loadingEdit) {
        return (
            <main className="min-h-screen bg-[#f6f8fa] flex flex-col">
                <Navbar />
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-slate-500">
                    <Loader2 size={28} className="animate-spin text-blue-700" />
                    <p className="text-sm font-semibold">جاري تحميل بيانات الفاتورة للتعديل...</p>
                </div>
            </main>
        )
    }

    if (editLoadError) {
        return (
            <main className="min-h-screen bg-[#f6f8fa] flex flex-col">
                <Navbar />
                <div className="flex-1 flex items-center justify-center p-6">
                    <div className="bg-white border border-gray-200 rounded-xl p-6 max-w-md w-full text-center space-y-4 shadow-sm">
                        <AlertTriangle size={32} className="text-rose-600 mx-auto" />
                        <h2 className="text-base font-bold text-slate-900">تعذر فتح الفاتورة للتعديل</h2>
                        <p className="text-xs text-slate-600">{editLoadError}</p>
                        <Link
                            href="/sales"
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                        >
                            <ArrowLeft size={14} />
                            <span>العودة لسجل المبيعات</span>
                        </Link>
                    </div>
                </div>
            </main>
        )
    }

    return (
        <>
            <main className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#f6f8fa] flex flex-col print:hidden">
                <Navbar />

                {/* Zero-Scroll Single-Viewport Container on Desktop */}
                <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2.5 sm:px-4 py-2 gap-2">
                    {/* 1. ULTRA-SLIM SINGLE-ROW HEADER (بيانات الفاتورة) */}
                    <section className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
                            {/* Instant Entry / List Switcher + Date */}
                            <div className="lg:col-span-3 flex items-center gap-1.5">
                                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200 shrink-0">
                                    <span className="h-7 px-2 rounded-md bg-blue-700 text-white text-[10px] font-extrabold flex items-center">
                                        {isEditMode ? 'تعديل' : 'إدخال'}
                                    </span>
                                    <Link
                                        href={isEditMode ? `/sales/${saleId}` : '/sales'}
                                        className="h-7 px-2 rounded-md text-slate-700 hover:bg-white hover:text-blue-700 text-[10px] font-bold flex items-center transition-colors"
                                        title={isEditMode ? 'العودة للفاتورة' : 'الانتقال لقائمة المبيعات'}
                                    >
                                        {isEditMode ? 'عرض' : 'القائمة'}
                                    </Link>
                                </div>
                                <div className="relative flex-1 min-w-0">
                                    <Calendar
                                        size={12}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                    />
                                    <input
                                        type="date"
                                        value={createdAt}
                                        onChange={e => setCreatedAt(e.target.value)}
                                        title="تاريخ الفاتورة"
                                        className="w-full h-8 pr-6 pl-1 rounded-lg border border-gray-300 bg-white text-[11px] font-mono font-semibold text-slate-800 outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>

                            {/* Customer Autocomplete + Quick Add */}
                            <div className="lg:col-span-3 flex items-center gap-1.5" ref={customerDropdownRef}>
                                {isEditMode && (
                                    <span className="h-8 px-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center shrink-0">
                                        {editMeta?.originalStatus === 'QUOTATION'
                                            ? `تعديل عرض سعر`
                                            : `تعديل #${editMeta?.invoiceNumber || saleId}`}
                                    </span>
                                )}
                                <div className="relative flex-1">
                                    <User
                                        size={13}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                    />
                                    <input
                                        type="text"
                                        value={customer}
                                        onFocus={() => setCustomerMenuOpen(true)}
                                        onChange={e => {
                                            setCustomer(e.target.value)
                                            setCustomerMenuOpen(true)
                                            if (selectedCustomerId) {
                                                const found = registeredCustomers.find(
                                                    c => String(c.id) === String(selectedCustomerId)
                                                )
                                                if (found && found.name !== e.target.value) {
                                                    setSelectedCustomerId('')
                                                }
                                            }
                                        }}
                                        placeholder="الزبون (ابحث عن مسجل أو عميل نقدي)..."
                                        className={`w-full h-8 pl-7 pr-7 rounded-lg border text-xs font-semibold outline-none transition-colors ${
                                            selectedCustomerId
                                                ? 'bg-blue-50/40 border-blue-400 text-slate-900'
                                                : 'bg-white border-gray-300 text-slate-800 focus:border-blue-600'
                                        }`}
                                    />
                                    {customer && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCustomer('')
                                                setSelectedCustomerId('')
                                            }}
                                            className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600"
                                            title="مسح الزبون"
                                        >
                                            <X size={13} />
                                        </button>
                                    )}

                                    {customerMenuOpen && (
                                        <div className="absolute top-full mt-1 right-0 left-0 bg-white border border-gray-200 rounded-xl shadow-xl z-50 max-h-56 overflow-y-auto divide-y divide-gray-100">
                                            <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                                                <span>الزبائن المسجلون ({registeredCustomers.length})</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCustomer('عميل نقدي')
                                                        setSelectedCustomerId('')
                                                        setCustomerMenuOpen(false)
                                                    }}
                                                    className="text-blue-700 hover:underline"
                                                >
                                                    عميل نقدي فوري
                                                </button>
                                            </div>
                                            {filteredCustomers.length === 0 ? (
                                                <div className="p-2.5 text-center text-xs text-slate-400">
                                                    لا يوجد زبون مطابق — سيُسجل بالاسم المدخل
                                                </div>
                                            ) : (
                                                filteredCustomers.map(c => (
                                                    <button
                                                        key={c.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedCustomerId(String(c.id))
                                                            setCustomer(c.name)
                                                            setCustomerMenuOpen(false)
                                                        }}
                                                        className="w-full px-3 py-1.5 text-right hover:bg-blue-50/70 flex items-center justify-between gap-2 text-xs transition-colors"
                                                    >
                                                        <div className="min-w-0">
                                                            <span className="font-semibold text-slate-900">{c.name}</span>
                                                            {c.phone && (
                                                                <span className="text-[10px] text-slate-400 mr-2 font-mono">
                                                                    {c.phone}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {Number(c.remainingBalance || 0) !== 0 && (
                                                            <span
                                                                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                                                    c.remainingBalance > 0
                                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                                }`}
                                                            >
                                                                {c.remainingBalance > 0
                                                                    ? `له ${Math.round(c.remainingBalance).toLocaleString('en-US')}`
                                                                    : `عليه ${Math.abs(Math.round(c.remainingBalance)).toLocaleString('en-US')}`}
                                                            </span>
                                                        )}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setNewCustName(customer && !selectedCustomerId ? customer : '')
                                        setShowNewCustomerModal(true)
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-700 text-blue-700 hover:text-white border border-blue-200 text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors"
                                    title="إضافة زبون جديد"
                                >
                                    <UserPlus size={13} />
                                    <span className="hidden sm:inline">زبون جديد</span>
                                </button>
                            </div>

                            {/* Customer Live Credit/Debt Chips */}
                            <div className="lg:col-span-2 flex items-center gap-1">
                                {selectedCustomer ? (
                                    <>
                                        <div
                                            className={`flex-1 h-8 px-2 rounded-lg border flex items-center justify-between text-[11px] ${
                                                availableCustomerBalance > 0
                                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                    : 'bg-slate-50 border-gray-200 text-slate-400'
                                            }`}
                                            title="رصيد دائن للزبون"
                                        >
                                            <span className="text-[10px] font-semibold">له:</span>
                                            <span className="font-mono font-bold tabular-nums">
                                                {availableCustomerBalance.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div
                                            className={`flex-1 h-8 px-2 rounded-lg border flex items-center justify-between text-[11px] ${
                                                customerDebtAmount > 0
                                                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                                                    : 'bg-slate-50 border-gray-200 text-slate-400'
                                            }`}
                                            title="مديونية على الزبون"
                                        >
                                            <span className="text-[10px] font-semibold">عليه:</span>
                                            <span className="font-mono font-bold tabular-nums">
                                                {customerDebtAmount.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                    </>
                                ) : (
                                    <div className="w-full h-8 px-2 rounded-lg border border-dashed border-gray-200 bg-slate-50/60 flex items-center justify-center text-[11px] text-slate-400">
                                        عميل نقدي
                                    </div>
                                )}
                            </div>

                            {/* Currency + Rate + FX Input Toggle + Online Indicator */}
                            <div className="lg:col-span-4 flex items-center gap-1.5">
                                <select
                                    value={currency}
                                    onChange={e => handleCurrencyChange(e.target.value as any)}
                                    title="العملة"
                                    className="flex-1 min-w-[96px] h-8 px-2 rounded-lg border border-gray-300 bg-white text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-600"
                                >
                                    <option value="SDG">جنيه (SDG)</option>
                                    <option value="USD">دولار (USD)</option>
                                    <option value="AED">درهم (AED)</option>
                                </select>
                                <input
                                    type="number"
                                    step="any"
                                    dir="ltr"
                                    title="سعر الصرف"
                                    value={currency === 'SDG' ? '1.00' : currencyRate}
                                    readOnly={currency === 'SDG'}
                                    onChange={e => handleCurrencyRateChange(e.target.value)}
                                    className={`w-[72px] shrink-0 h-8 px-1.5 rounded-lg border text-[11px] font-mono font-bold text-center tabular-nums outline-none ${
                                        currency === 'SDG'
                                            ? 'bg-slate-50 border-gray-200 text-slate-500'
                                            : 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                    }`}
                                />
                                {isForeignCurrency && (
                                    <button
                                        type="button"
                                        onClick={toggleInputInForeign}
                                        title="تبديل لغة إدخال الأسعار والدفعات بين العملة الأجنبية والجنيه"
                                        className={`h-8 px-2.5 rounded-lg border text-[10.5px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                                            useForeignInputs
                                                ? 'bg-blue-700 text-white border-blue-700'
                                                : 'bg-slate-50 text-slate-700 border-gray-300 hover:bg-blue-50 hover:text-blue-700'
                                        }`}
                                    >
                                        {useForeignInputs ? `إدخال بـ ${currency}` : 'إدخال بـ ج.س'}
                                    </button>
                                )}
                                {isOnline ? (
                                    <span
                                        title="متصل بالنظام"
                                        className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0"
                                    >
                                        <Wifi size={14} />
                                    </span>
                                ) : (
                                    <span
                                        title="أوفلاين — حفظ محلي"
                                        className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0"
                                    >
                                        <WifiOff size={14} />
                                    </span>
                                )}
                                {!isEditMode && offlineQueueCount > 0 && (
                                    <span
                                        title={`${offlineQueueCount} فواتير معلقة للمزامنة`}
                                        className="px-1.5 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-mono font-bold flex items-center gap-0.5 shrink-0"
                                    >
                                        <UploadCloud size={11} />
                                        {offlineQueueCount}
                                    </span>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* 2. FLEXIBLE MIDDLE INVOICE TABLE */}
                    <section className="flex-1 min-h-[175px] bg-white border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col overflow-hidden">
                        <div className="shrink-0 px-3 py-1.5 border-b border-gray-100 flex items-center justify-between gap-2 bg-slate-50/40">
                            <div className="flex items-center gap-2">
                                <h2 className="text-xs font-bold text-slate-900">تفاصيل الفاتورة</h2>
                                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                                    {validItems.length} صنف · {totalUnits} قطعة
                                </span>
                                <span className="hidden md:inline text-[11px] text-slate-400">
                                    بحث ذكي: اكتب مثلاً <code className="bg-slate-100 px-1 rounded text-slate-600">م <span dir="ltr">3*6</span> 1.5</code> أو <code className="bg-slate-100 px-1 rounded text-slate-600">ز <span dir="ltr">5*5</span></code>
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={addNewRow}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 hover:border-blue-200 text-[11px] font-semibold transition-colors"
                            >
                                <Plus size={13} />
                                <span>إضافة سطر</span>
                            </button>
                        </div>

                        <div
                            className="flex-1 min-h-0 overflow-y-auto overflow-x-auto"
                            onScroll={() => {
                                if (openRowDropdownId !== null) updateDropdownPosition(openRowDropdownId)
                            }}
                        >
                            <table className="w-full text-right border-collapse min-w-[740px]">
                                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                    <tr>
                                        <th className="py-1.5 px-2 text-center w-9">#</th>
                                        <th className="py-1.5 px-2 w-36">المخزن</th>
                                        <th className="py-1.5 px-2">الصنف (بحث تدريجي ذكي)</th>
                                        <th className="py-1.5 px-2 text-center w-24">المتاح</th>
                                        <th className="py-1.5 px-2 text-center w-20">الكمية</th>
                                        <th className="py-1.5 px-2 text-center w-32">
                                            {useForeignInputs ? `السعر (${currency})` : 'السعر (ج.س)'}
                                        </th>
                                        <th className="py-1.5 px-3 text-left w-36">
                                            {isForeignCurrency ? `الإجمالي (${currency} / ج.س)` : 'الإجمالي (ج.س)'}
                                        </th>
                                        <th className="py-1.5 px-1.5 text-center w-9"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-xs">
                                    {rows.map((row, idx) => {
                                        const stockAvail = getAvailableStockForRow(row)
                                        const isOverStock =
                                            row.productId !== null && row.quantity > stockAvail
                                        const isExternalBranch =
                                            row.dispatchBranchId !== activeBranchId &&
                                            row.productId !== null
                                        const lineTotal =
                                            row.productId !== null
                                                ? Math.round((row.price || 0) * (row.quantity || 0))
                                                : 0
                                        const floorWarn = belowFloorMap.get(row.rowId)
                                        const isPickerOpen = openRowDropdownId === row.rowId

                                        return (
                                            <tr
                                                key={row.rowId}
                                                className={`transition-colors ${
                                                    isExternalBranch
                                                        ? 'bg-amber-50/35'
                                                        : 'hover:bg-slate-50/60'
                                                }`}
                                            >
                                                <td className="py-1.5 px-2 text-center font-mono text-[11px] text-slate-400">
                                                    {idx + 1}
                                                </td>

                                                <td className="py-1.5 px-2">
                                                    <select
                                                        value={row.dispatchBranchId}
                                                        onChange={e =>
                                                            updateRowField(row.rowId, {
                                                                dispatchBranchId: parseInt(e.target.value, 10)
                                                            })
                                                        }
                                                        className={`w-full h-8 px-1.5 rounded-lg border text-[11px] font-semibold outline-none cursor-pointer ${
                                                            isExternalBranch
                                                                ? 'bg-amber-50 border-amber-300 text-amber-900'
                                                                : 'bg-white border-gray-200 text-slate-800 focus:border-blue-600'
                                                        }`}
                                                    >
                                                        {branches.map(b => (
                                                            <option key={b.id} value={b.id}>
                                                                {b.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>

                                                <td className="py-1.5 px-2" data-product-picker="true">
                                                    <div className="relative">
                                                        <input
                                                            ref={el => {
                                                                searchInputRefs.current[row.rowId] = el
                                                            }}
                                                            type="text"
                                                            value={row.searchQuery}
                                                            onFocus={() => openRowPicker(row.rowId)}
                                                            onChange={e => {
                                                                const val = e.target.value
                                                                updateRowField(row.rowId, {
                                                                    searchQuery: val,
                                                                    ...(row.productId && val !== row.name
                                                                        ? { productId: null, name: '', price: 0 }
                                                                        : {})
                                                                })
                                                                openRowPicker(row.rowId)
                                                            }}
                                                            onKeyDown={e => {
                                                                if (!isPickerOpen) {
                                                                    if (e.key === 'ArrowDown') openRowPicker(row.rowId)
                                                                    return
                                                                }
                                                                if (e.key === 'ArrowDown') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i =>
                                                                        Math.min(activeDropdownMatches.length - 1, i + 1)
                                                                    )
                                                                } else if (e.key === 'ArrowUp') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i => Math.max(0, i - 1))
                                                                } else if (
                                                                    e.key === 'Enter' &&
                                                                    activeDropdownMatches.length > 0
                                                                ) {
                                                                    e.preventDefault()
                                                                    const chosen =
                                                                        activeDropdownMatches[highlightedOptionIdx] ||
                                                                        activeDropdownMatches[0]
                                                                    if (chosen) selectProductForRow(row.rowId, chosen)
                                                                } else if (e.key === 'Escape') {
                                                                    setOpenRowDropdownId(null)
                                                                }
                                                            }}
                                                            placeholder="ابحث باختصار: م 3*6 عدنان 0.8 ..."
                                                            className={`w-full h-8 pl-7 pr-2.5 rounded-lg border text-xs font-semibold outline-none transition-colors ${
                                                                row.productId
                                                                    ? 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                                                    : 'bg-slate-50/70 border-gray-200 text-slate-800 focus:bg-white focus:border-blue-600'
                                                            }`}
                                                        />
                                                        <Search
                                                            size={12}
                                                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                                        />
                                                    </div>
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    {row.productId ? (
                                                        <span
                                                            className={`inline-flex items-center justify-center px-2 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums border ${
                                                                isOverStock || stockAvail <= 0
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            }`}
                                                        >
                                                            {stockAvail.toLocaleString('en-US')}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-300 font-mono">—</span>
                                                    )}
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    <input
                                                        ref={el => {
                                                            qtyInputRefs.current[row.rowId] = el
                                                        }}
                                                        type="number"
                                                        min="1"
                                                        dir="ltr"
                                                        disabled={!row.productId}
                                                        value={
                                                            row.productId
                                                                ? row.quantity === 0
                                                                    ? ''
                                                                    : row.quantity
                                                                : ''
                                                        }
                                                        onChange={e => {
                                                            const v = e.target.value
                                                            updateRowField(row.rowId, {
                                                                quantity:
                                                                    v === ''
                                                                        ? 0
                                                                        : Math.max(0, parseInt(v, 10) || 0)
                                                            })
                                                        }}
                                                        onBlur={e => {
                                                            if (
                                                                row.productId &&
                                                                (!e.target.value || parseInt(e.target.value, 10) < 1)
                                                            ) {
                                                                updateRowField(row.rowId, { quantity: 1 })
                                                            }
                                                        }}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault()
                                                                priceInputRefs.current[row.rowId]?.focus()
                                                                priceInputRefs.current[row.rowId]?.select()
                                                            }
                                                        }}
                                                        className="w-full h-8 px-1.5 rounded-lg border border-gray-300 disabled:border-gray-100 disabled:bg-slate-50 text-center font-mono font-bold text-xs text-slate-900 tabular-nums outline-none focus:border-blue-600"
                                                    />
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    <div className="flex flex-col items-center">
                                                        <input
                                                            ref={el => {
                                                                priceInputRefs.current[row.rowId] = el
                                                            }}
                                                            type="number"
                                                            min="0"
                                                            step={useForeignInputs ? 'any' : '1'}
                                                            dir="ltr"
                                                            disabled={!row.productId}
                                                            value={
                                                                !row.productId
                                                                    ? ''
                                                                    : useForeignInputs
                                                                    ? fxPriceStrings[row.rowId] ??
                                                                      sdgToFxStr(row.price)
                                                                    : row.price
                                                            }
                                                            onChange={e => {
                                                                const raw = e.target.value
                                                                if (useForeignInputs) {
                                                                    setFxPriceStrings(prev => ({
                                                                        ...prev,
                                                                        [row.rowId]: raw
                                                                    }))
                                                                    const fxVal = Math.max(0, parseFloat(raw) || 0)
                                                                    updateRowField(row.rowId, {
                                                                        price: Math.round(
                                                                            fxVal * effectiveCurrencyRateNum
                                                                        )
                                                                    })
                                                                } else {
                                                                    updateRowField(row.rowId, {
                                                                        price: Math.max(0, parseFloat(raw) || 0)
                                                                    })
                                                                }
                                                            }}
                                                            onKeyDown={e => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault()
                                                                    const nextRow = rows[idx + 1]
                                                                    if (nextRow) {
                                                                        searchInputRefs.current[nextRow.rowId]?.focus()
                                                                    } else {
                                                                        addNewRow()
                                                                    }
                                                                }
                                                            }}
                                                            className={`w-full h-8 px-2 rounded-lg border text-center font-mono font-bold text-xs tabular-nums outline-none transition-colors ${
                                                                !row.productId
                                                                    ? 'border-gray-100 bg-slate-50 text-slate-400'
                                                                    : floorWarn
                                                                    ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-600'
                                                                    : 'border-gray-300 bg-white text-blue-800 focus:border-blue-600'
                                                            }`}
                                                        />
                                                        {useForeignInputs && row.productId && row.price > 0 && !floorWarn && (
                                                            <span className="text-[9.5px] font-mono text-slate-400 mt-0.5 leading-none">
                                                                {row.price.toLocaleString('en-US')} ج.س
                                                            </span>
                                                        )}
                                                        {floorWarn && (
                                                            <span
                                                                title={
                                                                    canViewCosts
                                                                        ? `الحد الأدنى المسموح: ${floorWarn.minAllowedPriceSDG.toLocaleString('en-US')} ج.س`
                                                                        : 'السعر أقل من الحد المطلوب'
                                                                }
                                                                className="text-[9.5px] font-semibold text-rose-700 mt-0.5 leading-none"
                                                            >
                                                                السعر أقل من المطلوب
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                <td className="py-1.5 px-3 text-left font-mono tabular-nums whitespace-nowrap">
                                                    {row.productId ? (
                                                        isForeignCurrency ? (
                                                            <div className="leading-tight">
                                                                <div dir="ltr" className="font-bold text-xs text-blue-800">
                                                                    {formatForeignAmount(lineTotal)}
                                                                </div>
                                                                <div className="text-[10px] font-semibold text-slate-500">
                                                                    {lineTotal.toLocaleString('en-US')} ج.س
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="font-bold text-xs text-slate-900">
                                                                {lineTotal.toLocaleString('en-US')}
                                                            </span>
                                                        )
                                                    ) : (
                                                        <span className="text-slate-300">—</span>
                                                    )}
                                                </td>

                                                <td className="py-1.5 px-1.5 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => removeRow(row.rowId)}
                                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                        title="حذف السطر"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {/* 3. COMPACT BOTTOM DOCK (Cash + 5 Company Banks / Supplier + Summary + Actions) */}
                    <section className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
                        {/* RIGHT PANEL (lg:col-span-8): Payment Presets + Cash + 5-Bank Transfers Table */}
                        <div className="lg:col-span-8 flex flex-col gap-2">
                            {/* Tier A: Payment Presets + Notes + Cash Box (+ Optional Balance Deduction) */}
                            <div className="bg-white border border-gray-200 rounded-xl p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => applyQuickPayment('CASH')}
                                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 ${
                                                computedPaymentMethod === 'CASH' && remainingAmount === 0 && finalTotal > 0
                                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-emerald-50 hover:text-emerald-700'
                                            }`}
                                        >
                                            <Banknote size={12} />
                                            <span>نقداً بالكامل</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => applyQuickPayment('BANK')}
                                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 ${
                                                computedPaymentMethod === 'BANK' && remainingAmount === 0 && finalTotal > 0
                                                    ? 'bg-blue-700 text-white border-blue-700'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-blue-50 hover:text-blue-700'
                                            }`}
                                        >
                                            <Landmark size={12} />
                                            <span>بنكك بالكامل</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => applyQuickPayment('CREDIT')}
                                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                                computedPaymentMethod === 'CREDIT' && finalTotal > 0
                                                    ? 'bg-amber-600 text-white border-amber-600'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-amber-50 hover:text-amber-800'
                                            }`}
                                        >
                                            آجل
                                        </button>

                                        {availableCustomerBalance > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => applyQuickPayment('BALANCE')}
                                                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 ${
                                                    computedPaymentMethod === 'CUSTOMER_BALANCE'
                                                        ? 'bg-teal-600 text-white border-teal-600'
                                                        : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-600 hover:text-white'
                                                }`}
                                            >
                                                <Wallet size={12} />
                                                <span>خصم من الرصيد</span>
                                            </button>
                                        )}
                                    </div>

                                    {/* Inline Notes + Inline Floating Credit Policy (when remaining > 0) */}
                                    <div className="flex items-center gap-1.5 flex-1 min-w-[200px] justify-end">
                                        {remainingAmount > 0 && finalTotal > 0 && (
                                            <select
                                                value={creditPricingMode}
                                                onChange={e => setCreditPricingMode(e.target.value as any)}
                                                title="سياسة تسعير المتبقي الآجل"
                                                className="h-7 px-2 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-bold text-amber-950 outline-none shrink-0"
                                            >
                                                <option value="FIXED">آجل: ثابت بالجنيه</option>
                                                <option value="FLOATING_USD">آجل: متحرك بالدولار</option>
                                                <option value="FLOATING_AED">آجل: متحرك بالدرهم</option>
                                                <option value="FLOATING_ITEM_PRICE">آجل: سعر الصنف</option>
                                            </select>
                                        )}
                                        <input
                                            type="text"
                                            value={invoiceNotes}
                                            onChange={e => setInvoiceNotes(e.target.value)}
                                            placeholder="ملحوظات الفاتورة..."
                                            className="h-7 px-2.5 rounded-lg border border-gray-200 bg-slate-50/70 focus:bg-white text-[11px] text-slate-800 outline-none focus:border-blue-600 flex-1 max-w-[240px]"
                                        />
                                    </div>
                                </div>

                                {/* Compact Cash Box + Optional Customer Balance Deduction */}
                                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center pt-1.5 border-t border-gray-100">
                                    <div
                                        className={`${
                                            availableCustomerBalance > 0 ? 'md:col-span-7' : 'md:col-span-12'
                                        } flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-slate-50/80 border border-gray-200 rounded-lg px-2.5 py-1.5`}
                                    >
                                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1 shrink-0">
                                            <Banknote size={13} className="text-emerald-600" />
                                            <span>النقد:</span>
                                        </span>
                                        <select
                                            value={selectedCashAccountId}
                                            onChange={e => setSelectedCashAccountId(e.target.value)}
                                            className="h-7 px-2 rounded-md border border-gray-300 bg-white text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-600 flex-1 min-w-[140px]"
                                        >
                                            {cashAccounts.map(acc => (
                                                <option key={acc.id} value={acc.id}>
                                                    {acc.name}
                                                </option>
                                            ))}
                                        </select>
                                        <input
                                            type="number"
                                            min="0"
                                            step={useForeignInputs ? 'any' : '1'}
                                            dir="ltr"
                                            value={useForeignInputs ? fxCashInput : cashInput}
                                            onChange={e => {
                                                const raw = e.target.value
                                                if (useForeignInputs) {
                                                    setFxCashInput(raw)
                                                    const fxVal = Math.max(0, parseFloat(raw) || 0)
                                                    setCashInput(
                                                        raw === ''
                                                            ? ''
                                                            : String(Math.round(fxVal * effectiveCurrencyRateNum))
                                                    )
                                                } else {
                                                    setCashInput(raw)
                                                }
                                            }}
                                            placeholder={useForeignInputs ? `نقداً (${currency})` : 'المبلغ النقدي'}
                                            className="w-32 h-7 px-2 rounded-md border border-gray-300 bg-white text-xs font-mono font-bold text-emerald-700 tabular-nums outline-none focus:border-emerald-600"
                                        />
                                        {remainingAmount > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const nextSdg = cashAmountNum + remainingAmount
                                                    setCashInput(String(nextSdg))
                                                    if (useForeignInputs) setFxCashInput(sdgToFxStr(nextSdg))
                                                }}
                                                className="h-7 px-2 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[10.5px] font-semibold shrink-0 transition-colors"
                                            >
                                                المتبقي
                                            </button>
                                        )}
                                        {cashAmountNum > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setCashInput('')
                                                    setFxCashInput('')
                                                }}
                                                className="text-slate-400 hover:text-rose-600 p-0.5"
                                                title="تصفير النقد"
                                            >
                                                <X size={13} />
                                            </button>
                                        )}
                                    </div>

                                    {availableCustomerBalance > 0 && (
                                        <div className="md:col-span-5 flex items-center gap-1.5 bg-teal-50/70 border border-teal-200 rounded-lg px-2.5 py-1.5">
                                            <span className="text-[11px] font-bold text-teal-900 shrink-0">
                                                من الرصيد:
                                            </span>
                                            <input
                                                type="number"
                                                min="0"
                                                step={useForeignInputs ? 'any' : '1'}
                                                max={
                                                    useForeignInputs
                                                        ? Number(
                                                              (availableCustomerBalance / effectiveCurrencyRateNum).toFixed(2)
                                                          )
                                                        : availableCustomerBalance
                                                }
                                                dir="ltr"
                                                value={useForeignInputs ? fxBalanceInput : balanceDeductInput}
                                                onChange={e => {
                                                    const raw = e.target.value
                                                    if (useForeignInputs) {
                                                        setFxBalanceInput(raw)
                                                        const fxVal = Math.max(0, parseFloat(raw) || 0)
                                                        setBalanceDeductInput(
                                                            raw === ''
                                                                ? ''
                                                                : String(
                                                                      Math.min(
                                                                          availableCustomerBalance,
                                                                          Math.round(fxVal * effectiveCurrencyRateNum)
                                                                      )
                                                                  )
                                                        )
                                                    } else {
                                                        setBalanceDeductInput(raw)
                                                    }
                                                }}
                                                placeholder={useForeignInputs ? `0 (${currency})` : '0'}
                                                className="flex-1 min-w-[70px] h-7 px-2 rounded-md border border-teal-300 bg-white text-xs font-mono font-bold text-teal-800 tabular-nums outline-none"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const nextBal = Math.min(
                                                        availableCustomerBalance,
                                                        balanceAmountNum + remainingAmount
                                                    )
                                                    setBalanceDeductInput(String(nextBal))
                                                    if (useForeignInputs) setFxBalanceInput(sdgToFxStr(nextBal))
                                                }}
                                                className="h-7 px-2 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-[10.5px] font-semibold shrink-0"
                                            >
                                                خصم
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Tier B: Unified 5 Company Banks + Branch Default + Supplier Direct Transfer */}
                            <div className="bg-white border border-gray-200 rounded-xl p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <Landmark size={13} className="text-blue-700" />
                                        <h3 className="text-xs font-bold text-slate-900">
                                            التحويلات البنكية (حسابات الفروع والمدير أو تحويل لمورد)
                                        </h3>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded tabular-nums">
                                            جملة البنوك: {bankAmountNum.toLocaleString('en-US')} ج.س
                                        </span>
                                        <button
                                            type="button"
                                            onClick={addBankRow}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 text-[11px] font-semibold transition-colors"
                                        >
                                            <Plus size={12} />
                                            <span>إشعار إضافي</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="overflow-x-auto max-h-[108px] overflow-y-auto">
                                    <table className="w-full text-right border-collapse min-w-[600px] text-xs">
                                        <thead className="sticky top-0 bg-slate-50 border-y border-gray-200 text-[10.5px] font-semibold text-slate-600">
                                            <tr>
                                                <th className="py-1 px-1.5 w-36">رقم الإشعار</th>
                                                <th className="py-1 px-1.5">الحساب المستلم / البنك</th>
                                                <th className="py-1 px-1.5 w-32">المُرسِل</th>
                                                <th className="py-1 px-1.5 w-32 text-center">
                                                    {useForeignInputs ? `المبلغ (${currency})` : 'المبلغ (ج.س)'}
                                                </th>
                                                <th className="py-1 px-1 w-8"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {bankTransfers.map(tr => {
                                                const st = receiptChecks[tr.id]
                                                const isDup = Boolean(st?.isDuplicate || st?.intraDuplicate)
                                                const isSupplierRow = tr.destinationType === 'SUPPLIER'
                                                const selectValue = isSupplierRow
                                                    ? SUPPLIER_TRANSFER_VALUE
                                                    : tr.bankName || defaultBranchBank
                                                const hasLegacyBank =
                                                    !isSupplierRow &&
                                                    Boolean(tr.bankName) &&
                                                    !companyBankNamesSet.has(tr.bankName)

                                                return (
                                                    <tr key={tr.id} className={isDup ? 'bg-rose-50/50' : ''}>
                                                        <td className="py-1 px-1.5 align-top">
                                                            <input
                                                                type="text"
                                                                dir="ltr"
                                                                value={tr.bankRef}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, { bankRef: e.target.value })
                                                                }
                                                                placeholder="رقم الإشعار..."
                                                                className={`w-full h-7 px-2 rounded-md border font-mono text-[11px] text-right outline-none ${
                                                                    isDup
                                                                        ? 'border-rose-400 bg-rose-50 text-rose-800 font-bold'
                                                                        : st?.validFormat && !st?.checking
                                                                        ? 'border-emerald-300 bg-emerald-50/30 text-slate-900'
                                                                        : 'border-gray-300 bg-white text-slate-900 focus:border-blue-600'
                                                                }`}
                                                            />
                                                            {!st?.checking && isDup && (
                                                                <span className="text-[9.5px] font-bold text-rose-700 flex items-center gap-0.5 mt-0.5">
                                                                    <ShieldAlert size={10} />
                                                                    <span>مكرر اليوم!</span>
                                                                </span>
                                                            )}
                                                            {!st?.checking && !isDup && st?.validFormat && (
                                                                <span className="text-[9.5px] font-semibold text-emerald-700 flex items-center gap-0.5 mt-0.5">
                                                                    <ShieldCheck size={10} />
                                                                    <span>سليم ({st.normalizedRef})</span>
                                                                </span>
                                                            )}
                                                        </td>

                                                        <td className="py-1 px-1.5 align-top">
                                                            <div className="flex items-center gap-1">
                                                                <select
                                                                    value={selectValue}
                                                                    onChange={e => {
                                                                        const val = e.target.value
                                                                        if (val === SUPPLIER_TRANSFER_VALUE) {
                                                                            updateBankRow(tr.id, {
                                                                                destinationType: 'SUPPLIER',
                                                                                userTouchedBank: true
                                                                            })
                                                                        } else {
                                                                            updateBankRow(tr.id, {
                                                                                destinationType: 'COMPANY',
                                                                                bankName: val,
                                                                                supplierId: '',
                                                                                userTouchedBank: true
                                                                            })
                                                                        }
                                                                    }}
                                                                    className={`${
                                                                        isSupplierRow ? 'w-40 shrink-0' : 'w-full'
                                                                    } h-7 px-1.5 rounded-md border text-[11px] font-semibold outline-none transition-colors ${
                                                                        isSupplierRow
                                                                            ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                                                            : 'bg-white border-gray-300 text-slate-800 focus:border-blue-600'
                                                                    }`}
                                                                >
                                                                    {COMPANY_BANKS.map(b => (
                                                                        <option key={b.key} value={b.name}>
                                                                            {b.name}
                                                                            {b.name === defaultBranchBank
                                                                                ? ' (بنك الفرع)'
                                                                                : ''}
                                                                        </option>
                                                                    ))}
                                                                    {hasLegacyBank && (
                                                                        <option value={tr.bankName}>
                                                                            {tr.bankName} (سابق)
                                                                        </option>
                                                                    )}
                                                                    <option value={SUPPLIER_TRANSFER_VALUE}>
                                                                        حساب مورد (تحويل مباشر)
                                                                    </option>
                                                                </select>

                                                                {isSupplierRow && (
                                                                    <select
                                                                        value={tr.supplierId}
                                                                        onChange={e =>
                                                                            updateBankRow(tr.id, {
                                                                                supplierId: e.target.value
                                                                            })
                                                                        }
                                                                        className="flex-1 min-w-[120px] h-7 px-1.5 rounded-md border border-indigo-300 bg-indigo-50/40 text-[11px] font-semibold text-indigo-950 outline-none"
                                                                    >
                                                                        <option value="">-- اختر المورد --</option>
                                                                        {registeredSuppliers.map(s => (
                                                                            <option key={s.id} value={s.id}>
                                                                                {s.name}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                )}
                                                            </div>
                                                        </td>

                                                        <td className="py-1 px-1.5 align-top">
                                                            <input
                                                                type="text"
                                                                value={tr.sender}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, { sender: e.target.value })
                                                                }
                                                                placeholder="اختياري"
                                                                className="w-full h-7 px-2 rounded-md border border-gray-300 bg-white text-[11px] text-slate-800 outline-none focus:border-blue-600"
                                                            />
                                                        </td>

                                                        <td className="py-1 px-1.5 align-top">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step={useForeignInputs ? 'any' : '1'}
                                                                dir="ltr"
                                                                value={
                                                                    useForeignInputs
                                                                        ? fxBankAmounts[tr.id] ??
                                                                          sdgToFxStr(parseFloat(tr.amount) || 0)
                                                                        : tr.amount
                                                                }
                                                                onChange={e => {
                                                                    const raw = e.target.value
                                                                    if (useForeignInputs) {
                                                                        setFxBankAmounts(prev => ({
                                                                            ...prev,
                                                                            [tr.id]: raw
                                                                        }))
                                                                        const fxVal = Math.max(0, parseFloat(raw) || 0)
                                                                        updateBankRow(tr.id, {
                                                                            amount:
                                                                                raw === ''
                                                                                    ? ''
                                                                                    : String(
                                                                                          Math.round(
                                                                                              fxVal *
                                                                                                  effectiveCurrencyRateNum
                                                                                          )
                                                                                      )
                                                                        })
                                                                    } else {
                                                                        updateBankRow(tr.id, { amount: raw })
                                                                    }
                                                                }}
                                                                placeholder="0"
                                                                className="w-full h-7 px-2 rounded-md border border-gray-300 bg-white text-center font-mono font-bold text-xs text-blue-800 tabular-nums outline-none focus:border-blue-600"
                                                            />
                                                        </td>

                                                        <td className="py-1 px-1 align-top text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeBankRow(tr.id)}
                                                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                                title="حذف الإشعار"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        {/* LEFT PANEL (lg:col-span-4): Compact Financial Summary (Foreign Primary ON TOP!) + Direct Actions */}
                        <aside className="lg:col-span-4 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2">
                            <div className="space-y-1.5 text-xs">
                                {/* Subtotal + Discount */}
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 font-semibold">إجمالي الفاتورة</span>
                                    {isForeignCurrency ? (
                                        <div className="text-left leading-tight">
                                            <span dir="ltr" className="font-mono font-bold text-slate-900 tabular-nums block">
                                                {formatForeignAmount(subtotal)}
                                            </span>
                                            <span className="font-mono text-[10px] text-slate-400 tabular-nums block">
                                                {subtotal.toLocaleString('en-US')} ج.س
                                            </span>
                                        </div>
                                    ) : (
                                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                                            {subtotal.toLocaleString('en-US')}{' '}
                                            <span className="text-[10px] font-sans text-slate-400">ج.س</span>
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                    <label className="text-slate-500 font-semibold">
                                        {useForeignInputs ? `الخصم (${currency})` : 'الخصم (ج.س)'}
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step={useForeignInputs ? 'any' : '1'}
                                        dir="ltr"
                                        value={useForeignInputs ? fxDiscountInput : discount}
                                        onChange={e => {
                                            const raw = e.target.value
                                            if (useForeignInputs) {
                                                setFxDiscountInput(raw)
                                                const fxVal = Math.max(0, parseFloat(raw) || 0)
                                                setDiscount(
                                                    raw === ''
                                                        ? ''
                                                        : String(Math.round(fxVal * effectiveCurrencyRateNum))
                                                )
                                            } else {
                                                setDiscount(raw)
                                            }
                                        }}
                                        placeholder="0"
                                        className="w-28 h-7 px-2 rounded-md border border-gray-300 bg-white text-left font-mono font-bold text-xs text-slate-900 tabular-nums outline-none focus:border-blue-600"
                                    />
                                </div>

                                {/* Net Required Total — Foreign Currency BIG ON TOP, SDG Underneath */}
                                <div className="border-t border-gray-200 pt-1.5 flex items-center justify-between">
                                    <span className="text-slate-900 font-bold text-xs">الإجمالي المطلوب</span>
                                    {isForeignCurrency ? (
                                        <div className="text-left leading-tight">
                                            <div
                                                dir="ltr"
                                                className="font-mono font-bold text-lg text-blue-700 tabular-nums leading-none"
                                            >
                                                {formatForeignAmount(finalTotal)}
                                            </div>
                                            <div className="font-mono font-semibold text-[11px] text-slate-500 tabular-nums mt-0.5">
                                                {finalTotal.toLocaleString('en-US')}{' '}
                                                <span className="text-[9.5px] font-sans">ج.س</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <span className="font-mono font-bold text-lg text-blue-700 tabular-nums leading-none">
                                            {finalTotal.toLocaleString('en-US')}{' '}
                                            <span className="text-[10px] font-sans font-semibold text-slate-500">
                                                ج.س
                                            </span>
                                        </span>
                                    )}
                                </div>

                                {/* Side-by-side Paid & Remaining Chips */}
                                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                                        <span className="text-[10px] font-semibold text-emerald-800 block leading-none">
                                            إجمالي السداد
                                        </span>
                                        {isForeignCurrency ? (
                                            <div className="mt-0.5 leading-tight">
                                                <span
                                                    dir="ltr"
                                                    className="font-mono font-bold text-sm text-emerald-700 tabular-nums block"
                                                >
                                                    {formatForeignAmount(effectivePaidAmount)}
                                                </span>
                                                <span className="font-mono text-[10px] text-emerald-800/75 tabular-nums block">
                                                    {effectivePaidAmount.toLocaleString('en-US')} ج.س
                                                </span>
                                            </div>
                                        ) : (
                                            <span className="font-mono font-bold text-sm text-emerald-700 tabular-nums block mt-0.5">
                                                {effectivePaidAmount.toLocaleString('en-US')}
                                            </span>
                                        )}
                                    </div>

                                    <div
                                        className={`rounded-lg px-2.5 py-1.5 border ${
                                            remainingAmount > 0
                                                ? 'bg-amber-50 border-amber-300 text-amber-950'
                                                : 'bg-slate-50 border-gray-200 text-slate-700'
                                        }`}
                                    >
                                        <span className="text-[10px] font-semibold block leading-none">
                                            {remainingAmount > 0 ? 'المتبقي (آجل)' : 'حالة السداد'}
                                        </span>
                                        {remainingAmount > 0 ? (
                                            isForeignCurrency ? (
                                                <div className="mt-0.5 leading-tight">
                                                    <span
                                                        dir="ltr"
                                                        className="font-mono font-bold text-sm text-amber-800 tabular-nums block"
                                                    >
                                                        {formatForeignAmount(remainingAmount)}
                                                    </span>
                                                    <span className="font-mono text-[10px] text-amber-900/75 tabular-nums block">
                                                        {remainingAmount.toLocaleString('en-US')} ج.س
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-bold text-sm text-amber-800 tabular-nums block mt-0.5">
                                                    {remainingAmount.toLocaleString('en-US')}
                                                </span>
                                            )
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 mt-0.5">
                                                <CheckCircle size={12} />
                                                <span>{finalTotal > 0 ? 'خالص السداد' : '—'}</span>
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Auto-Surplus Transfer Banner (with Currency & Exchange Rate) */}
                                {overpaymentSurplus > 0 && (
                                    <div className="text-[10.5px] bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-2.5 py-1.5 font-semibold leading-snug">
                                        {selectedCustomerId ? (
                                            <>
                                                فائض سداد{' '}
                                                {isForeignCurrency ? (
                                                    <>
                                                        <span dir="ltr" className="font-mono font-bold text-blue-800">
                                                            +{formatForeignAmount(overpaymentSurplus)}
                                                        </span>{' '}
                                                        <span className="text-slate-600 font-mono">
                                                            ({overpaymentSurplus.toLocaleString('en-US')} ج.س بسعر{' '}
                                                            {effectiveCurrencyRateNum.toLocaleString('en-US')})
                                                        </span>
                                                    </>
                                                ) : (
                                                    <span className="font-mono font-bold text-blue-800">
                                                        +{overpaymentSurplus.toLocaleString('en-US')} ج.س
                                                    </span>
                                                )}{' '}
                                                يُرحّل تلقائياً لرصيد الزبون ({customer}).
                                            </>
                                        ) : (
                                            <>
                                                فائض (+{overpaymentSurplus.toLocaleString('en-US')} ج.س) — اختر زبوناً
                                                مسجلاً لترحيله تلقائياً لرصيده.
                                            </>
                                        )}
                                    </div>
                                )}

                                {/* Hidden Profit-Floor Guard Alert */}
                                {belowFloorList.length > 0 && (
                                    <div
                                        className={`rounded-lg px-2.5 py-1.5 border text-[10.5px] space-y-1 ${
                                            canSellBelowCost
                                                ? 'bg-amber-50 border-amber-300 text-amber-950'
                                                : 'bg-rose-50 border-rose-300 text-rose-900'
                                        }`}
                                    >
                                        <div className="flex items-center gap-1 font-bold">
                                            <AlertTriangle
                                                size={13}
                                                className={
                                                    canSellBelowCost
                                                        ? 'text-amber-600 shrink-0'
                                                        : 'text-rose-600 shrink-0'
                                                }
                                            />
                                            <span>
                                                {canViewCosts
                                                    ? `السعر أقل من الحد المطلوب (${belowFloorList.length} صنف · فارق ${totalBelowFloorDiff.toLocaleString('en-US')} ج.س)`
                                                    : `تنبيه: السعر أقل من الحد المطلوب (${belowFloorList.length} صنف) — راجع المدير`}
                                            </span>
                                        </div>
                                        {canSellBelowCost && (
                                            <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                                                <input
                                                    type="checkbox"
                                                    checked={confirmBelowCost}
                                                    onChange={e => setConfirmBelowCost(e.target.checked)}
                                                    className="w-3.5 h-3.5 rounded accent-amber-600"
                                                />
                                                <span>أوافق كمدير على البيع وتوثيقه</span>
                                            </label>
                                        )}
                                    </div>
                                )}

                                {(hasBlockingDuplicateReceipt || serverDuplicateError) && (
                                    <div className="rounded-lg px-2.5 py-1.5 bg-rose-50 border border-rose-300 text-rose-900 text-[10.5px] font-semibold flex items-center gap-1.5">
                                        <ShieldAlert size={13} className="text-rose-600 shrink-0" />
                                        <span>
                                            {serverDuplicateError?.error || 'رقم إشعار بنكي مكرر بنفس اليوم!'}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Compact Action Buttons Dock */}
                            <div className="space-y-1.5 pt-1">
                                <div className="grid grid-cols-12 gap-1.5">
                                    <Button
                                        type="button"
                                        variant="primary"
                                        onClick={() => handleSubmit('PRINT')}
                                        disabled={
                                            saving ||
                                            validItems.length === 0 ||
                                            hasBlockingDuplicateReceipt ||
                                            hasBelowFloorBlock
                                        }
                                        className="col-span-7 h-9 text-xs font-bold flex items-center justify-center gap-1.5 px-2"
                                    >
                                        {saving && savingMode === 'PRINT' ? (
                                            <Loader2 size={14} className="animate-spin" />
                                        ) : (
                                            <Printer size={14} />
                                        )}
                                        <span>{isEditMode ? 'حفظ وطباعة A4' : 'حفظ وطباعة A4'}</span>
                                        <kbd className="hidden xl:inline-block text-[9px] font-mono bg-white/20 px-1 rounded">
                                            F9
                                        </kbd>
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="primary"
                                        onClick={() => handleSubmit('SAVE')}
                                        disabled={
                                            saving ||
                                            validItems.length === 0 ||
                                            hasBlockingDuplicateReceipt ||
                                            hasBelowFloorBlock
                                        }
                                        className="col-span-5 h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white flex items-center justify-center gap-1.5 px-2"
                                    >
                                        {saving && savingMode === 'SAVE' ? (
                                            <Loader2 size={13} className="animate-spin" />
                                        ) : (
                                            <Save size={13} />
                                        )}
                                        <span>{isEditMode ? 'حفظ التعديل' : 'حفظ'}</span>
                                    </Button>
                                </div>

                                <div className="grid grid-cols-3 gap-1.5">
                                    {isEditMode && editMeta?.originalStatus !== 'QUOTATION' ? (
                                        <Link
                                            href={`/sales/${saleId}`}
                                            className="h-8 rounded-lg border border-gray-200 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                                        >
                                            <Eye size={12} />
                                            <span>معاينة</span>
                                        </Link>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => handleSubmit('QUOTATION')}
                                            disabled={saving || validItems.length === 0}
                                            className="h-8 text-[11px] font-semibold flex items-center justify-center gap-1 px-1.5"
                                        >
                                            <FileText size={12} />
                                            <span>عرض سعر</span>
                                        </Button>
                                    )}

                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => handleResetVoucher(true)}
                                        disabled={saving}
                                        className="h-8 text-[11px] font-semibold flex items-center justify-center gap-1 px-1.5"
                                    >
                                        <RotateCcw size={12} />
                                        <span>{isEditMode ? 'تراجع' : 'جديد'}</span>
                                    </Button>

                                    <Link
                                        href={isEditMode ? `/sales/${saleId}` : '/sales'}
                                        className="h-8 rounded-lg border border-gray-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                                    >
                                        <ArrowLeft size={12} />
                                        <span>خروج</span>
                                    </Link>
                                </div>
                            </div>
                        </aside>
                    </section>
                </div>
            </main>

            {/* Fixed Floating Smart Product Search Popover */}
            {openRowDropdownId !== null && dropdownCoords && activeDropdownRow && (
                <div
                    data-product-dropdown="true"
                    dir="rtl"
                    style={{
                        position: 'fixed',
                        top: dropdownCoords.openUpward ? undefined : dropdownCoords.top,
                        bottom: dropdownCoords.openUpward
                            ? window.innerHeight - dropdownCoords.top
                            : undefined,
                        left: dropdownCoords.left,
                        width: dropdownCoords.width,
                        zIndex: 60
                    }}
                    className="bg-white border border-gray-200 rounded-xl shadow-2xl max-h-64 overflow-y-auto divide-y divide-gray-100 print:hidden"
                >
                    <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[10.5px] text-slate-500 font-semibold sticky top-0 border-b border-gray-100">
                        <span>
                            النتائج المطابقة ({activeDropdownMatches.length})
                            {activeDropdownRow.searchQuery.trim()
                                ? ` — «${activeDropdownRow.searchQuery.trim()}»`
                                : ''}
                        </span>
                        <span className="text-[10px] text-slate-400">↑↓ للتنقل · Enter للاختيار</span>
                    </div>

                    {activeDropdownMatches.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                            لا توجد أصناف مطابقة — جرّب اختصاراً مثل <code className="bg-slate-100 px-1 rounded">م 3*6</code>
                        </div>
                    ) : (
                        activeDropdownMatches.map((prod, optIdx) => {
                            const bStocks = getProductBranchStocks(prod)
                            const isActive = optIdx === highlightedOptionIdx
                            const autoSuggestedPrice = getAutoPriceForProduct(prod)

                            return (
                                <button
                                    key={prod.id}
                                    type="button"
                                    onMouseDown={e => {
                                        e.preventDefault()
                                        selectProductForRow(activeDropdownRow.rowId, prod)
                                    }}
                                    onMouseEnter={() => setHighlightedOptionIdx(optIdx)}
                                    className={`w-full px-3 py-2 text-right flex items-center justify-between gap-3 text-xs transition-colors ${
                                        isActive
                                            ? 'bg-blue-50 text-blue-950'
                                            : 'hover:bg-slate-50 text-slate-800'
                                    }`}
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                                            <span>{prod.name}</span>
                                            {prod.thickness !== null && prod.thickness !== undefined && (
                                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                                                    {prod.thickness}مم
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10px]">
                                            {bStocks.length > 0 ? (
                                                bStocks.map(bs => (
                                                    <span
                                                        key={bs.branchId}
                                                        className={`font-mono px-1.5 rounded ${
                                                            bs.quantity > 0
                                                                ? 'bg-emerald-50 text-emerald-700'
                                                                : 'bg-slate-100 text-slate-400'
                                                        }`}
                                                    >
                                                        {bs.shortName}: {bs.quantity}
                                                    </span>
                                                ))
                                            ) : (
                                                <span className="text-slate-500 font-mono">
                                                    المتاح: {prod.quantity}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-left shrink-0">
                                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                                            {autoSuggestedPrice.toLocaleString('en-US')}
                                        </span>
                                        <span className="text-[10px] text-slate-400 mr-1">ج.س</span>
                                    </div>
                                </button>
                            )
                        })
                    )}
                </div>
            )}

            {/* Inline Quick-Add Customer Modal */}
            {showNewCustomerModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
                    onClick={() => !creatingCustomer && setShowNewCustomerModal(false)}
                >
                    <form
                        onSubmit={handleCreateQuickCustomer}
                        onClick={e => e.stopPropagation()}
                        className="bg-white border border-gray-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
                    >
                        <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <UserPlus size={17} className="text-blue-700" />
                                <h3 className="text-sm font-bold text-slate-900">إضافة زبون جديد</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowNewCustomerModal(false)}
                                className="p-1 text-slate-400 hover:text-slate-600"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="p-5 space-y-3 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    اسم الزبون <span className="text-rose-600">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    value={newCustName}
                                    onChange={e => setNewCustName(e.target.value)}
                                    placeholder="الاسم الكامل للزبون أو التاجر"
                                    className="w-full h-9 px-3 rounded-lg border border-gray-300 outline-none focus:border-blue-600"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                                    <input
                                        type="text"
                                        dir="ltr"
                                        value={newCustPhone}
                                        onChange={e => setNewCustPhone(e.target.value)}
                                        placeholder="09xxxxxxxx"
                                        className="w-full h-9 px-3 rounded-lg border border-gray-300 font-mono text-right outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">الشركة / الورشة</label>
                                    <input
                                        type="text"
                                        value={newCustCompany}
                                        onChange={e => setNewCustCompany(e.target.value)}
                                        placeholder="اختياري"
                                        className="w-full h-9 px-3 rounded-lg border border-gray-300 outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">العنوان / المدينة</label>
                                <input
                                    type="text"
                                    value={newCustAddress}
                                    onChange={e => setNewCustAddress(e.target.value)}
                                    placeholder="اختياري"
                                    className="w-full h-9 px-3 rounded-lg border border-gray-300 outline-none focus:border-blue-600"
                                />
                            </div>
                        </div>

                        <div className="px-5 py-3 bg-slate-50 border-t border-gray-200 flex items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setShowNewCustomerModal(false)}
                                disabled={creatingCustomer}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" variant="primary" size="sm" disabled={creatingCustomer}>
                                {creatingCustomer ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    <Check size={14} />
                                )}
                                <span>حفظ واختيار الزبون</span>
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            {/* SAP Approval Request / Admin Override Modal (Credit Limit & Min Profit Floor) */}
            {approvalPrompt && (
                <div
                    className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 print:hidden"
                    onClick={e => {
                        if (e.target === e.currentTarget && !sendingApproval) setApprovalPrompt(null)
                    }}
                >
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg border border-slate-200 border-t-2 border-t-amber-600 overflow-hidden">
                        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                            <h3 className="font-extrabold text-amber-950 text-sm">
                                {approvalPrompt.type === 'CREDIT_LIMIT_OVERRIDE'
                                    ? 'تجاوز السقف الائتماني — مطلوب اعتماد إداري'
                                    : 'السعر أقل من الحد الأدنى — مطلوب اعتماد إداري'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setApprovalPrompt(null)}
                                className="text-amber-700 hover:text-amber-950"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-3.5 space-y-2.5 text-xs">
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 whitespace-pre-line font-semibold leading-relaxed">
                                {approvalPrompt.details}
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                    مبرر / ملاحظة للمدير العام (اختياري):
                                </label>
                                <input
                                    type="text"
                                    value={approvalNote}
                                    onChange={e => setApprovalNote(e.target.value)}
                                    placeholder="مثال: عميل قديم ومضمون وسيسدد خلال 48 ساعة..."
                                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 font-semibold outline-none focus:border-blue-600"
                                />
                            </div>
                        </div>

                        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setApprovalPrompt(null)}
                                disabled={sendingApproval}
                                className="h-8 px-3 text-xs font-bold"
                            >
                                تراجع للتعديل
                            </Button>

                            {approvalPrompt.canAdminOverride && (
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={sendingApproval}
                                    onClick={async () => {
                                        setSendingApproval(true)
                                        try {
                                            const res = await fetch('/api/sales', {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({
                                                    ...approvalPrompt.payload,
                                                    overrideCreditLimit: true,
                                                    confirmBelowCost: true
                                                })
                                            })
                                            const data = await res.json().catch(() => ({}))
                                            if (res.ok && data.id) {
                                                const targetUrl =
                                                    approvalPrompt.submitType === 'PRINT'
                                                        ? `/sales/${data.id}?print=1`
                                                        : `/sales/${data.id}`
                                                setApprovalPrompt(null)
                                                router.push(targetUrl)
                                                router.refresh()
                                            } else {
                                                alert(data.error || 'تعذر اعتماد الفاتورة')
                                            }
                                        } finally {
                                            setSendingApproval(false)
                                        }
                                    }}
                                    className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                                >
                                    {sendingApproval ? 'جاري الإصدار...' : 'تجاوز واعتماد فوري (مدير)'}
                                </Button>
                            )}

                            <Button
                                type="button"
                                size="sm"
                                disabled={sendingApproval}
                                onClick={async () => {
                                    setSendingApproval(true)
                                    try {
                                        const res = await fetch('/api/approvals', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                                type: approvalPrompt.type,
                                                priority: 'URGENT',
                                                title: approvalPrompt.title,
                                                summary: approvalPrompt.details,
                                                amount: finalTotal,
                                                currency,
                                                customerId: approvalPrompt.payload.customerId,
                                                customerName: approvalPrompt.payload.customer,
                                                requesterNotes: approvalNote.trim() || null,
                                                payload: approvalPrompt.payload,
                                                branchId: activeBranchId
                                            })
                                        })
                                        const data = await res.json().catch(() => ({}))
                                        if (res.ok) {
                                            const reqNo = data.request?.requestNumber
                                                ? `#APR-${String(data.request.requestNumber).padStart(4, '0')}`
                                                : ''
                                            setApprovalPrompt(null)
                                            alert(
                                                `تم إرسال الفاتورة بنجاح إلى مركز اعتمادات المدير العام (${reqNo}). فور موافقة المدير ستصدر الفاتورة تلقائياً في سجل المبيعات!`
                                            )
                                            router.push('/approvals')
                                        } else {
                                            alert(data.error || 'تعذر إرسال طلب الاعتماد')
                                        }
                                    } finally {
                                        setSendingApproval(false)
                                    }
                                }}
                                className="h-8 px-3.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold"
                            >
                                {sendingApproval ? 'جاري الإرسال...' : 'إرسال لمركز اعتمادات المدير'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Offline Success Dialog Modal */}
            {showOfflineSuccessModal && offlineSavedSale && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 print:hidden">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-gray-200">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl shrink-0">
                                <CheckCircle size={26} />
                            </div>
                            <div>
                                <h3 className="text-base font-bold text-slate-900">تم حفظ الفاتورة محلياً</h3>
                                <p className="text-xs text-slate-500">سيتم رفعها تلقائياً فور عودة الإنترنت.</p>
                            </div>
                        </div>

                        <div className="bg-slate-50 p-3.5 rounded-xl border border-gray-200 space-y-1.5 text-xs">
                            <div className="flex justify-between">
                                <span className="text-slate-500">الرقم المؤقت:</span>
                                <span className="font-mono font-bold text-blue-700">{offlineSavedSale.localId}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-500">الزبون:</span>
                                <span className="font-bold text-slate-900">{offlineSavedSale.customer}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-500">الإجمالي:</span>
                                <span className="font-mono font-bold text-slate-900">
                                    {offlineSavedSale.total.toLocaleString('en-US')} ج.س
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <Button variant="primary" onClick={() => window.print()} className="w-full">
                                <Printer size={15} />
                                <span>طباعة إيصال محلي</span>
                            </Button>
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    setShowOfflineSuccessModal(false)
                                    setOfflineSavedSale(null)
                                }}
                                className="w-full"
                            >
                                فاتورة جديدة
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Offline Print Template */}
            {offlineSavedSale && (
                <div className="hidden print:block p-8 font-sans max-w-2xl mx-auto text-slate-900" dir="rtl">
                    <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                        <h1 className="text-xl font-bold">المصنع السوداني الماليزي</h1>
                        <p className="text-xs text-slate-600">إيصال مبيعات محلي (وضع أوفلاين)</p>
                        <p className="text-xs font-mono mt-1">{offlineSavedSale.localId}</p>
                    </div>
                    <div className="flex justify-between text-xs mb-4">
                        <span>الزبون: {offlineSavedSale.customer}</span>
                        <span>الإجمالي: {offlineSavedSale.total.toLocaleString('en-US')} ج.س</span>
                    </div>
                </div>
            )}
        </>
    )
}
