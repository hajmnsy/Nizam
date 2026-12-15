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
    Building2,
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
    Loader2
} from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
    cacheCatalogData,
    getCachedCatalog,
    enqueueOfflineSale,
    getOfflineSalesQueue
} from '@/lib/offlineStorage'
import { computeProductLandedCost } from '@/lib/costing'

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
    dispatchBranchId: number
}

interface BankTransferRow {
    id: number
    bankName: string
    customBankName: string
    bankRef: string
    amount: string
    sender: string
    recipient: string
    destinationType: 'COMPANY' | 'SUPPLIER'
    supplierId: string
}

interface CashAccountOption {
    id: number
    name: string
    branchId: number | null
    currentBalance?: number
}

const POPULAR_BANKS = [
    'بنك الخرطوم (بنكك)',
    'بنك فيصل الإسلامي (فوري)',
    'بنك أم درمان الوطني (أوكاش)',
    'بنك النيل',
    'البنك الأهلي السوداني',
    'بنك العمال الوطني',
    'بنك البركة السوداني',
    'بنك دبي الإسلامي (DIB)',
    'مصرف أبوظبي الإسلامي (ADIB)',
    'بنك الإمارات دبي الوطني (ENBD)',
    'أخرى (تحديد يدوي)'
]

function getTodaySudanStr() {
    const now = new Date(Date.now() + 2 * 60 * 60 * 1000)
    return now.toISOString().split('T')[0]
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
        dispatchBranchId: defaultBranchId
    }
}

function createEmptyBankRow(seedOffset = 0): BankTransferRow {
    return {
        id: Date.now() + Math.floor(Math.random() * 100000) + seedOffset,
        bankName: 'بنك الخرطوم (بنكك)',
        customBankName: '',
        bankRef: '',
        amount: '',
        sender: '',
        recipient: '',
        destinationType: 'COMPANY',
        supplierId: ''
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

export default function NewSaleVoucherPage() {
    const router = useRouter()

    // Catalog & master data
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
    const [canSellBelowCost, setCanSellBelowCost] = useState<boolean>(false)
    const [confirmBelowCost, setConfirmBelowCost] = useState<boolean>(false)

    // Invoice Header State
    const [createdAt, setCreatedAt] = useState<string>(getTodaySudanStr())
    const [customer, setCustomer] = useState<string>('')
    const [selectedCustomerId, setSelectedCustomerId] = useState<string>('')
    const [customerMenuOpen, setCustomerMenuOpen] = useState<boolean>(false)
    const customerDropdownRef = useRef<HTMLDivElement>(null)
    const [currency, setCurrency] = useState<'SDG' | 'USD' | 'AED'>('SDG')
    const [currencyRate, setCurrencyRate] = useState<string>('1')
    const [invoiceNotes, setInvoiceNotes] = useState<string>('')

    // Inline Quick-Add Customer Modal
    const [showNewCustomerModal, setShowNewCustomerModal] = useState<boolean>(false)
    const [newCustName, setNewCustName] = useState<string>('')
    const [newCustPhone, setNewCustPhone] = useState<string>('')
    const [newCustCompany, setNewCustCompany] = useState<string>('')
    const [newCustAddress, setNewCustAddress] = useState<string>('')
    const [creatingCustomer, setCreatingCustomer] = useState<boolean>(false)

    // Invoice Items Table State (starts with 3 ready rows like a classic accounting voucher)
    const [rows, setRows] = useState<InvoiceRow[]>([
        createEmptyRow(1, 1),
        createEmptyRow(1, 2),
        createEmptyRow(1, 3)
    ])
    const [openRowDropdownId, setOpenRowDropdownId] = useState<number | null>(null)
    const [highlightedOptionIdx, setHighlightedOptionIdx] = useState<number>(0)
    const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
    const priceInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
    const searchInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

    // Payment & Summary State (All on ONE screen — NO Cheques, NO Tax/Freight/Porterage!)
    const [discount, setDiscount] = useState<string>('')
    const [cashInput, setCashInput] = useState<string>('')
    const [balanceDeductInput, setBalanceDeductInput] = useState<string>('')
    const [creditPricingMode, setCreditPricingMode] = useState<
        'FIXED' | 'FLOATING_USD' | 'FLOATING_AED' | 'FLOATING_ITEM_PRICE'
    >('FIXED')
    const [bankTransfers, setBankTransfers] = useState<BankTransferRow[]>([createEmptyBankRow(1)])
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

        Promise.all([
            fetch('/api/products', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/products?allBranches=true', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/customers', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/treasury/accounts', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
        ])
            .then(([productsData, crossBranchData, rateData, branchesData, customersData, suppliersData, userData, accountsData]) => {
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

                if (Array.isArray(branchesData)) setBranches(branchesData)
                else {
                    const cached = getCachedCatalog()
                    if (cached.branches.length > 0) setBranches(cached.branches)
                }

                if (Array.isArray(customersData)) setRegisteredCustomers(customersData)
                else {
                    const cached = getCachedCatalog()
                    if (cached.customers.length > 0) setRegisteredCustomers(cached.customers)
                }

                if (userData) {
                    setCanSellBelowCost(
                        String(userData.role || '').toUpperCase() === 'ADMIN' ||
                            Boolean(userData.permissions?.canSellBelowCost)
                    )
                }

                const getCookie = (name: string) => {
                    if (typeof document === 'undefined') return null
                    const value = `; ${document.cookie}`
                    const parts = value.split(`; ${name}=`)
                    if (parts.length === 2) return parts.pop()?.split(';').shift()
                    return null
                }

                const activeBranchCookie = getCookie('active_branch_id')
                let currentBranchId = 1
                if (activeBranchCookie && !isNaN(parseInt(activeBranchCookie, 10))) {
                    currentBranchId = parseInt(activeBranchCookie, 10)
                } else if (userData?.branchId) {
                    currentBranchId = userData.branchId
                } else if (Array.isArray(branchesData) && branchesData.length > 0) {
                    currentBranchId = branchesData[0].id
                }

                setActiveBranchId(currentBranchId)
                setRows(prev =>
                    prev.map(r => (r.productId ? r : { ...r, dispatchBranchId: currentBranchId }))
                )

                // Populate Cash Box selector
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
                if (cashList.length > 0) {
                    setCashAccounts(cashList)
                    const preferred =
                        cashList.find(c => c.branchId === currentBranchId) || cashList[0]
                    if (preferred) setSelectedCashAccountId(String(preferred.id))
                } else if (Array.isArray(branchesData) && branchesData.length > 0) {
                    const fallbackCash = branchesData.map((b: any) => ({
                        id: b.id,
                        name: `خزنة الكاش — ${b.name}`,
                        branchId: b.id
                    }))
                    setCashAccounts(fallbackCash)
                    setSelectedCashAccountId(String(currentBranchId))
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
            })
            .catch(() => {
                const cached = getCachedCatalog()
                if (cached.products.length > 0) setProducts(cached.products)
                if (cached.customers.length > 0) setRegisteredCustomers(cached.customers)
                if (cached.branches.length > 0) setBranches(cached.branches)
                if (cached.exchangeRate > 0) setExchangeRate(cached.exchangeRate)
            })

        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
            window.removeEventListener('jawda_offline_queue_updated', handleQueue)
        }
    }, [])

    // Click outside handlers for dropdowns
    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
                setCustomerMenuOpen(false)
            }
            const target = e.target as HTMLElement
            if (!target.closest('[data-product-picker="true"]')) {
                setOpenRowDropdownId(null)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    // Sync currency rate when currency switches
    const handleCurrencyChange = (nextCur: 'SDG' | 'USD' | 'AED') => {
        setCurrency(nextCur)
        if (nextCur === 'SDG') {
            setCurrencyRate('1')
        } else if (nextCur === 'USD') {
            setCurrencyRate(exchangeRate > 0 ? String(exchangeRate) : '')
        } else if (nextCur === 'AED') {
            setCurrencyRate(aedExchangeRate > 0 ? String(aedExchangeRate) : '')
        }
    }

    // Lookup stock across branches for any product
    const getProductBranchStocks = (product: { sku?: string | null; name: string }) => {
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
    }

    const getAvailableStockForRow = (row: InvoiceRow): number => {
        if (!row.productId) return 0
        const branchStocks = getProductBranchStocks({ sku: row.sku, name: row.name })
        const match = branchStocks.find(bs => bs.branchId === row.dispatchBranchId)
        if (match !== undefined) return match.quantity
        const orig = products.find(p => p.id === row.productId)
        return row.dispatchBranchId === activeBranchId ? Number(orig?.quantity || 0) : 0
    }

    // Filter products for an inline row dropdown
    const getMatchingProducts = (query: string) => {
        const q = query.trim().toLowerCase()
        let list = products
        if (q) {
            const terms = q.split(/\s+/)
            list = products.filter(p => {
                const hay = `${p.name} ${p.type || ''} ${p.sku || ''} ${p.category?.name || ''} ${p.thickness || ''}`.toLowerCase()
                return terms.every(t => hay.includes(t))
            })
        }
        return list.slice(0, 18)
    }

    // Row actions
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

        setRows(prev => {
            const updated = prev.map(r =>
                r.rowId === rowId
                    ? {
                          ...r,
                          productId: product.id,
                          sku: product.sku ?? null,
                          name: product.name,
                          searchQuery: product.name,
                          price: Number(product.price || 0),
                          purchasePriceUSD: Number(product.purchasePriceUSD || 0),
                          transportCostUSD: Number(product.transportCostUSD ?? 15),
                          weightPerUnit: Number(product.weightPerUnit || 0),
                          thickness: product.thickness ?? null,
                          quantity: r.quantity > 0 ? r.quantity : 1,
                          dispatchBranchId: chosenBranchId
                      }
                    : r
            )
            // Always keep at least one blank row ready at the bottom for rapid entry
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
        }, 30)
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

    // Valid filled items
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

    const availableCustomerBalance = Math.max(
        0,
        Math.round(Number(selectedCustomer?.remainingBalance || 0))
    )
    const customerDebtAmount =
        selectedCustomer && Number(selectedCustomer.remainingBalance || 0) < 0
            ? Math.abs(Math.round(Number(selectedCustomer.remainingBalance)))
            : 0

    // Reset balance deduction if customer changes to one with no credit
    useEffect(() => {
        if (availableCustomerBalance <= 0 && balanceDeductInput) {
            setBalanceDeductInput('')
        }
    }, [availableCustomerBalance, balanceDeductInput])

    // Live Debounced Same-Day Last-5-Digits Bank Receipt Check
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
                    [t.id]: { checking: false, validFormat: true, isDuplicate: true, intraDuplicate: true, normalizedRef: norm }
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
                    const res = await fetch(
                        `/api/bank-receipts/check?ref=${encodeURIComponent(t.bankRef)}&date=${encodeURIComponent(createdAt)}`,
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
                    setReceiptChecks(prev => ({
                        ...prev,
                        [t.id]: { checking: false }
                    }))
                }
            }, 250)

            timers.push(timer)
        })

        return () => timers.forEach(clearTimeout)
    }, [bankTransfers, isOnline, createdAt])

    const hasBlockingDuplicateReceipt = useMemo(
        () =>
            bankTransfers.some(t => {
                const st = receiptChecks[t.id]
                return Boolean(st?.isDuplicate || st?.intraDuplicate)
            }),
        [bankTransfers, receiptChecks]
    )

    // Authoritative Single-Screen Payment Math (Cash + Bankk + Balance Deduction)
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

    // Auto-classify authoritative paymentMethod based on filled payment channels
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

    // Quick 1-Click Payment Preset Actions
    const applyQuickPayment = (preset: 'CASH' | 'BANK' | 'CREDIT' | 'BALANCE') => {
        setServerDuplicateError(null)
        if (preset === 'CASH') {
            setCashInput(finalTotal > 0 ? String(finalTotal) : '')
            setBalanceDeductInput('')
            setBankTransfers([createEmptyBankRow(1)])
        } else if (preset === 'BANK') {
            setCashInput('')
            setBalanceDeductInput('')
            setBankTransfers(prev => {
                if (prev.length === 0) {
                    return [{ ...createEmptyBankRow(1), amount: finalTotal > 0 ? String(finalTotal) : '' }]
                }
                const first = prev[0]
                return [{ ...first, amount: finalTotal > 0 ? String(finalTotal) : '' }]
            })
        } else if (preset === 'CREDIT') {
            setCashInput('')
            setBalanceDeductInput('')
            setBankTransfers([createEmptyBankRow(1)])
        } else if (preset === 'BALANCE' && availableCustomerBalance > 0) {
            const deduct = Math.min(finalTotal, availableCustomerBalance)
            setBalanceDeductInput(deduct > 0 ? String(deduct) : '')
            setCashInput('')
            setBankTransfers([createEmptyBankRow(1)])
        }
    }

    const addBankRow = () => {
        const prefill = remainingAmount > 0 ? String(remainingAmount) : ''
        setBankTransfers(prev => [...prev, { ...createEmptyBankRow(prev.length + 1), amount: prefill }])
    }

    const removeBankRow = (id: number) => {
        setBankTransfers(prev => {
            const next = prev.filter(r => r.id !== id)
            return next.length === 0 ? [createEmptyBankRow(1)] : next
        })
    }

    const updateBankRow = (id: number, patch: Partial<BankTransferRow>) => {
        setBankTransfers(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
    }

    // Silent Below-Cost Guard (hidden during normal sales, triggers instantly if price < true landed cost)
    const belowCostMap = useMemo(() => {
        const map = new Map<
            number,
            {
                rowId: number
                productName: string
                netUnitPrice: number
                landedUnitCostSDG: number
                lossPerUnitSDG: number
                totalLossSDG: number
            }
        >()
        if (exchangeRate <= 0 || validItems.length === 0) return map
        const discountRatio = subtotal > 0 && discountNum > 0 ? Math.min(1, discountNum / subtotal) : 0
        for (const item of validItems) {
            const origProd = products.find(p => p.id === item.productId)
            const costInfo = computeProductLandedCost(origProd || item, exchangeRate)
            if (!costInfo.hasValidCost || costInfo.landedUnitCostSDG <= 0) continue
            const netUnitPrice = Math.round((item.price || 0) * (1 - discountRatio))
            if (netUnitPrice < costInfo.landedUnitCostSDG - 1) {
                const lossPerUnitSDG = costInfo.landedUnitCostSDG - netUnitPrice
                map.set(item.rowId, {
                    rowId: item.rowId,
                    productName: item.name,
                    netUnitPrice,
                    landedUnitCostSDG: costInfo.landedUnitCostSDG,
                    lossPerUnitSDG,
                    totalLossSDG: lossPerUnitSDG * (item.quantity || 1)
                })
            }
        }
        return map
    }, [validItems, products, discountNum, subtotal, exchangeRate])

    const belowCostList = useMemo(() => Array.from(belowCostMap.values()), [belowCostMap])
    const totalBelowCostLoss = useMemo(
        () => belowCostList.reduce((sum, x) => sum + x.totalLossSDG, 0),
        [belowCostList]
    )
    const hasBelowCostBlock = belowCostList.length > 0 && (!canSellBelowCost || !confirmBelowCost)

    useEffect(() => {
        if (belowCostList.length === 0 && confirmBelowCost) {
            setConfirmBelowCost(false)
        }
    }, [belowCostList.length, confirmBelowCost])

    // Reset Voucher for New Invoice
    const handleResetVoucher = (askConfirm = true) => {
        if (askConfirm && validItems.length > 0) {
            if (!confirm('هل تريد تفريغ الفاتورة الحالية وبدء فاتورة جديدة؟')) return
        }
        setCreatedAt(getTodaySudanStr())
        setCustomer('')
        setSelectedCustomerId('')
        setCurrency('SDG')
        setCurrencyRate('1')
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
        setBankTransfers([createEmptyBankRow(1)])
        setReceiptChecks({})
        setServerDuplicateError(null)
        setConfirmBelowCost(false)
    }

    // Inline Quick-Add Customer Handler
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
                const enriched = {
                    ...data,
                    remainingBalance: Number(data.remainingBalance || 0)
                }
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

    // Submit Invoice (Save | Save & Print A4 | Quotation)
    const handleSubmit = async (mode: 'SAVE' | 'PRINT' | 'QUOTATION') => {
        if (validItems.length === 0) {
            alert('الرجاء إضافة صنف واحد على الأقل في جدول الفاتورة')
            return
        }

        const isQuotation = mode === 'QUOTATION'

        if (!isQuotation && hasBlockingDuplicateReceipt) {
            alert('يوجد رقم إشعار بنكي مكرر بنفس اليوم — يرجى مراجعة جدول سدادات بنكك أولاً.')
            return
        }

        if (!isQuotation && belowCostList.length > 0) {
            if (!canSellBelowCost) {
                alert(
                    `لا تملك صلاحية البيع بأقل من التكلفة الحقيقية!\n${belowCostList
                        .map(
                            v =>
                                `• ${v.productName}: السعر الصافي (${v.netUnitPrice.toLocaleString()}) أقل من التكلفة (${v.landedUnitCostSDG.toLocaleString()} ج.س)`
                        )
                        .join('\n')}`
                )
                return
            }
            if (!confirmBelowCost) {
                const ok = confirm(
                    `تنبيه: يوجد ${belowCostList.length} صنف بسعر أقل من التكلفة الحقيقية (فارق ${totalBelowCostLoss.toLocaleString()} ج.س).\nهل تؤكد الموافقة على اعتماد الفاتورة وتوثيقها في سجل الرقابة؟`
                )
                if (!ok) return
                setConfirmBelowCost(true)
            }
        }

        // Validate supplier-direct bank transfers
        const nonEmptyBankRows = bankTransfers.filter(
            t => (parseFloat(t.amount) || 0) > 0 || t.bankRef.trim() !== ''
        )
        if (!isQuotation && nonEmptyBankRows.length > 0) {
            const missingSup = nonEmptyBankRows.find(
                t => t.destinationType === 'SUPPLIER' && !t.supplierId
            )
            if (missingSup) {
                alert('اخترت «تحويل لمورد» في أحد سطور بنكك — يرجى اختيار اسم المورد المستفيد أولاً.')
                return
            }
        }

        const activeTransfers = !isQuotation
            ? nonEmptyBankRows.map(t => {
                  const isSup = t.destinationType === 'SUPPLIER' && Boolean(t.supplierId)
                  const supObj = isSup
                      ? registeredSuppliers.find(s => String(s.id) === String(t.supplierId))
                      : null
                  const resolvedBank =
                      t.bankName === 'أخرى (تحديد يدوي)'
                          ? t.customBankName.trim() || 'تحويل بنكي'
                          : t.bankName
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
            currencyRate: parseFloat(currencyRate) || 1,
            creditPricingMode: finalStatus === 'CREDIT' ? creditPricingMode : 'FIXED',
            saleExchangeRate: exchangeRate > 0 ? exchangeRate : parseFloat(currencyRate) || 1,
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
            confirmBelowCost: belowCostList.length > 0 && canSellBelowCost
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
        setSavingMode(mode)
        setServerDuplicateError(null)

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            handleOfflineSave()
            setSaving(false)
            setSavingMode(null)
            return
        }

        try {
            const res = await fetch('/api/sales', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submitPayload)
            })
            const data = await res.json()
            if (res.ok) {
                const targetUrl =
                    mode === 'PRINT' ? `/sales/${data.id}?print=1` : `/sales/${data.id}`
                router.push(targetUrl)
                router.refresh()
            } else {
                if (res.status === 409 && data.duplicateDetails) {
                    setServerDuplicateError(data)
                }
                alert(`${data.error || 'حدث خطأ أثناء حفظ الفاتورة'}${data.details ? `\n${data.details}` : ''}`)
            }
        } catch {
            handleOfflineSave()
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
                if (validItems.length > 0 && !saving && !hasBlockingDuplicateReceipt && !hasBelowCostBlock) {
                    handleSubmit('PRINT')
                }
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    })

    const activeBranchName =
        branches.find(b => b.id === activeBranchId)?.name || 'الفرع الرئيسي'

    return (
        <>
            <main className="min-h-screen bg-[#f6f8fa] pb-12 print:hidden">
                <Navbar />

                <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-3.5 animate-fade-in">
                    {/* 1. COMPACT INVOICE HEADER CARD (بيانات الفاتورة) */}
                    <section className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                        {/* Top Title & Status Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
                            <div className="flex items-center gap-2.5">
                                <Link
                                    href="/sales"
                                    className="w-8 h-8 rounded-lg border border-gray-200 text-slate-600 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center transition-colors"
                                    title="العودة لسجل المبيعات"
                                >
                                    <ArrowLeft size={16} />
                                </Link>
                                <div>
                                    <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                                        بيانات فاتورة المبيعات
                                    </h1>
                                    <p className="text-[11px] text-slate-500">
                                        {activeBranchName} · شاشة إدخال موحّدة ومباشرة
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                                {isOnline ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                                        <Wifi size={12} />
                                        <span>متصل بالنظام</span>
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                                        <WifiOff size={12} />
                                        <span>وضع أوفلاين (حفظ محلي)</span>
                                    </span>
                                )}
                                {offlineQueueCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
                                        <UploadCloud size={12} />
                                        <span>{offlineQueueCount} معلقة</span>
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Header Inputs Row: Date | Customer + Quick Add + Balance Pills | Currency & Rate */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                            {/* Date */}
                            <div className="lg:col-span-2">
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                    <Calendar size={12} className="text-slate-400" />
                                    <span>التاريخ</span>
                                </label>
                                <input
                                    type="date"
                                    value={createdAt}
                                    onChange={e => setCreatedAt(e.target.value)}
                                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-semibold text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                                />
                            </div>

                            {/* Customer Autocomplete + Quick Add Button */}
                            <div className="lg:col-span-5" ref={customerDropdownRef}>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                    <User size={12} className="text-slate-400" />
                                    <span>الزبون</span>
                                </label>
                                <div className="flex items-center gap-1.5">
                                    <div className="relative flex-1">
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
                                            placeholder="ابحث عن زبون مسجل أو اكتب اسم عميل نقدي..."
                                            className={`w-full h-9 pl-7 pr-3 rounded-lg border text-xs font-semibold outline-none transition-colors ${
                                                selectedCustomerId
                                                    ? 'bg-blue-50/40 border-blue-400 text-slate-900'
                                                    : 'bg-white border-gray-300 text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
                                            }`}
                                        />
                                        {customer ? (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setCustomer('')
                                                    setSelectedCustomerId('')
                                                }}
                                                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600"
                                                title="مسح الزبون"
                                            >
                                                <X size={14} />
                                            </button>
                                        ) : (
                                            <Search
                                                size={13}
                                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                            />
                                        )}

                                        {customerMenuOpen && (
                                            <div className="absolute top-full mt-1 right-0 left-0 bg-white border border-gray-200 rounded-xl shadow-lg z-40 max-h-60 overflow-y-auto divide-y divide-gray-100">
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
                                                    <div className="p-3 text-center text-xs text-slate-400">
                                                        لا يوجد زبون مطابق — سيُسجل بالاسم المدخل أو أضفه كزبون جديد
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
                                                            className="w-full px-3 py-2 text-right hover:bg-blue-50/70 flex items-center justify-between gap-2 text-xs transition-colors"
                                                        >
                                                            <div className="min-w-0">
                                                                <div className="font-semibold text-slate-900 truncate">
                                                                    {c.name}
                                                                </div>
                                                                {(c.phone || c.company) && (
                                                                    <div className="text-[10px] text-slate-500 truncate">
                                                                        {[c.company, c.phone].filter(Boolean).join(' · ')}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            {Number(c.remainingBalance || 0) !== 0 && (
                                                                <span
                                                                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${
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
                                        className="h-9 px-3 rounded-lg bg-blue-50 hover:bg-blue-700 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-700 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                                        title="إضافة زبون جديد فوراً دون مغادرة الفاتورة"
                                    >
                                        <UserPlus size={14} />
                                        <span className="hidden sm:inline">زبون جديد</span>
                                    </button>
                                </div>
                            </div>

                            {/* Live Customer Balance Status Indicators (Green Credit / Rose Debt) */}
                            <div className="lg:col-span-2 flex items-center gap-1.5 h-9">
                                {selectedCustomer ? (
                                    <>
                                        <div
                                            className={`flex-1 h-9 px-2.5 rounded-lg border flex flex-col justify-center leading-tight ${
                                                availableCustomerBalance > 0
                                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                    : 'bg-slate-50 border-gray-200 text-slate-400'
                                            }`}
                                            title="الرصيد الدائن (أمانة لصالح الزبون)"
                                        >
                                            <span className="text-[9px] font-semibold">له (رصيد)</span>
                                            <span className="text-xs font-mono font-bold tabular-nums">
                                                {availableCustomerBalance.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div
                                            className={`flex-1 h-9 px-2.5 rounded-lg border flex flex-col justify-center leading-tight ${
                                                customerDebtAmount > 0
                                                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                                                    : 'bg-slate-50 border-gray-200 text-slate-400'
                                            }`}
                                            title="المديونية السابقة على الزبون"
                                        >
                                            <span className="text-[9px] font-semibold">عليه (دين)</span>
                                            <span className="text-xs font-mono font-bold tabular-nums">
                                                {customerDebtAmount.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                    </>
                                ) : (
                                    <div className="w-full h-9 px-3 rounded-lg border border-dashed border-gray-200 bg-slate-50/70 flex items-center justify-center text-[11px] text-slate-400">
                                        عميل نقدي / غير محدد
                                    </div>
                                )}
                            </div>

                            {/* Currency & Exchange Rate */}
                            <div className="lg:col-span-3 grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        العملة
                                    </label>
                                    <select
                                        value={currency}
                                        onChange={e => handleCurrencyChange(e.target.value as any)}
                                        className="w-full h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                    >
                                        <option value="SDG">جنيه (SDG)</option>
                                        <option value="USD">دولار (USD)</option>
                                        <option value="AED">درهم (AED)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        سعر الصرف
                                    </label>
                                    <input
                                        type="number"
                                        step="any"
                                        dir="ltr"
                                        value={currency === 'SDG' ? '1.00' : currencyRate}
                                        readOnly={currency === 'SDG'}
                                        onChange={e => setCurrencyRate(e.target.value)}
                                        className={`w-full h-9 px-2.5 rounded-lg border text-xs font-mono font-bold text-center tabular-nums outline-none ${
                                            currency === 'SDG'
                                                ? 'bg-slate-50 border-gray-200 text-slate-500'
                                                : 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                        }`}
                                    />
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* 2. SIMPLIFIED INLINE INVOICE ITEMS TABLE (تفاصيل الفاتورة — 6 Clean Columns Only!) */}
                    <section className="bg-white border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="px-4 py-2.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h2 className="text-sm font-bold text-slate-900">تفاصيل الفاتورة</h2>
                                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                                    {validItems.length} صنف · {totalUnits} قطعة
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={addNewRow}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 hover:border-blue-200 text-xs font-semibold transition-colors"
                            >
                                <Plus size={14} />
                                <span>إضافة سطر</span>
                            </button>
                        </div>

                        <div className="overflow-x-auto lg:overflow-visible">
                            <table className="w-full text-right border-collapse min-w-[760px]">
                                <thead>
                                    <tr className="bg-slate-50/90 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                        <th className="py-2.5 px-2 text-center w-10">#</th>
                                        <th className="py-2.5 px-2 w-40">المخزن</th>
                                        <th className="py-2.5 px-2">الصنف (ابحث بالاسم أو المقاس)</th>
                                        <th className="py-2.5 px-2 text-center w-28">المتاح بالمخزن</th>
                                        <th className="py-2.5 px-2 text-center w-24">الكمية</th>
                                        <th className="py-2.5 px-2 text-center w-32">السعر (ج.س)</th>
                                        <th className="py-2.5 px-3 text-left w-36">الإجمالي (ج.س)</th>
                                        <th className="py-2.5 px-2 text-center w-11"></th>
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
                                        const bcWarn = belowCostMap.get(row.rowId)
                                        const isPickerOpen = openRowDropdownId === row.rowId
                                        const matchingProducts = isPickerOpen
                                            ? getMatchingProducts(row.searchQuery)
                                            : []

                                        return (
                                            <tr
                                                key={row.rowId}
                                                className={`transition-colors ${
                                                    isExternalBranch
                                                        ? 'bg-amber-50/35'
                                                        : 'hover:bg-slate-50/60'
                                                }`}
                                            >
                                                {/* Row # */}
                                                <td className="py-2 px-2 text-center font-mono text-[11px] text-slate-400">
                                                    {idx + 1}
                                                </td>

                                                {/* Warehouse Selector */}
                                                <td className="py-2 px-2">
                                                    <select
                                                        value={row.dispatchBranchId}
                                                        onChange={e =>
                                                            updateRowField(row.rowId, {
                                                                dispatchBranchId: parseInt(e.target.value, 10)
                                                            })
                                                        }
                                                        className={`w-full h-9 px-2 rounded-lg border text-xs font-semibold outline-none cursor-pointer ${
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

                                                {/* Inline Searchable Product Combobox */}
                                                <td className="py-2 px-2 relative" data-product-picker="true">
                                                    <div className="relative">
                                                        <input
                                                            ref={el => {
                                                                searchInputRefs.current[row.rowId] = el
                                                            }}
                                                            type="text"
                                                            value={row.searchQuery}
                                                            onFocus={() => {
                                                                setOpenRowDropdownId(row.rowId)
                                                                setHighlightedOptionIdx(0)
                                                            }}
                                                            onChange={e => {
                                                                const val = e.target.value
                                                                updateRowField(row.rowId, {
                                                                    searchQuery: val,
                                                                    ...(row.productId && val !== row.name
                                                                        ? { productId: null, name: '', price: 0 }
                                                                        : {})
                                                                })
                                                                setOpenRowDropdownId(row.rowId)
                                                                setHighlightedOptionIdx(0)
                                                            }}
                                                            onKeyDown={e => {
                                                                if (!isPickerOpen) {
                                                                    if (e.key === 'ArrowDown') {
                                                                        setOpenRowDropdownId(row.rowId)
                                                                    }
                                                                    return
                                                                }
                                                                if (e.key === 'ArrowDown') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i =>
                                                                        Math.min(matchingProducts.length - 1, i + 1)
                                                                    )
                                                                } else if (e.key === 'ArrowUp') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i => Math.max(0, i - 1))
                                                                } else if (e.key === 'Enter' && matchingProducts.length > 0) {
                                                                    e.preventDefault()
                                                                    const chosen =
                                                                        matchingProducts[highlightedOptionIdx] ||
                                                                        matchingProducts[0]
                                                                    if (chosen) selectProductForRow(row.rowId, chosen)
                                                                } else if (e.key === 'Escape') {
                                                                    setOpenRowDropdownId(null)
                                                                }
                                                            }}
                                                            placeholder="اكتب اسم الصنف أو المقاس للاختيار..."
                                                            className={`w-full h-9 pl-7 pr-3 rounded-lg border text-xs font-semibold outline-none transition-colors ${
                                                                row.productId
                                                                    ? 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                                                    : 'bg-slate-50/70 border-gray-200 text-slate-800 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
                                                            }`}
                                                        />
                                                        <Search
                                                            size={13}
                                                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                                        />

                                                        {isPickerOpen && (
                                                            <div className="absolute top-full mt-1 right-0 left-0 min-w-[360px] bg-white border border-gray-200 rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto divide-y divide-gray-100">
                                                                {matchingProducts.length === 0 ? (
                                                                    <div className="p-3 text-center text-xs text-slate-400">
                                                                        لا توجد أصناف مطابقة للبحث
                                                                    </div>
                                                                ) : (
                                                                    matchingProducts.map((prod, optIdx) => {
                                                                        const bStocks = getProductBranchStocks(prod)
                                                                        const isActive = optIdx === highlightedOptionIdx
                                                                        return (
                                                                            <button
                                                                                key={prod.id}
                                                                                type="button"
                                                                                onMouseDown={e => {
                                                                                    e.preventDefault()
                                                                                    selectProductForRow(row.rowId, prod)
                                                                                }}
                                                                                onMouseEnter={() =>
                                                                                    setHighlightedOptionIdx(optIdx)
                                                                                }
                                                                                className={`w-full px-3 py-2 text-right flex items-center justify-between gap-3 text-xs transition-colors ${
                                                                                    isActive
                                                                                        ? 'bg-blue-50 text-blue-950'
                                                                                        : 'hover:bg-slate-50 text-slate-800'
                                                                                }`}
                                                                            >
                                                                                <div className="min-w-0 flex-1">
                                                                                    <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                                                                                        <span>{prod.name}</span>
                                                                                        {prod.thickness && (
                                                                                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                                                                                                {prod.thickness}مم
                                                                                            </span>
                                                                                        )}
                                                                                    </div>
                                                                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                                                                                        {bStocks.length > 0 ? (
                                                                                            bStocks.map(bs => (
                                                                                                <span
                                                                                                    key={bs.branchId}
                                                                                                    className={`font-mono px-1.5 py-0.2 rounded ${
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
                                                                                        {Number(prod.price || 0).toLocaleString('en-US')}
                                                                                    </span>
                                                                                    <span className="text-[10px] text-slate-400 mr-1">
                                                                                        ج.س
                                                                                    </span>
                                                                                </div>
                                                                            </button>
                                                                        )
                                                                    })
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Available Stock in Chosen Warehouse */}
                                                <td className="py-2 px-2 text-center">
                                                    {row.productId ? (
                                                        <span
                                                            className={`inline-flex items-center justify-center px-2 py-1 rounded-md text-[11px] font-mono font-bold tabular-nums border ${
                                                                isOverStock
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : stockAvail > 0
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                            }`}
                                                        >
                                                            {stockAvail.toLocaleString('en-US')}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-300 font-mono">—</span>
                                                    )}
                                                </td>

                                                {/* Quantity */}
                                                <td className="py-2 px-2 text-center">
                                                    <input
                                                        ref={el => {
                                                            qtyInputRefs.current[row.rowId] = el
                                                        }}
                                                        type="number"
                                                        min="1"
                                                        dir="ltr"
                                                        disabled={!row.productId}
                                                        value={row.productId ? (row.quantity === 0 ? '' : row.quantity) : ''}
                                                        onChange={e => {
                                                            const v = e.target.value
                                                            updateRowField(row.rowId, {
                                                                quantity: v === '' ? 0 : Math.max(0, parseInt(v, 10) || 0)
                                                            })
                                                        }}
                                                        onBlur={e => {
                                                            if (row.productId && (!e.target.value || parseInt(e.target.value, 10) < 1)) {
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
                                                        className="w-full h-9 px-2 rounded-lg border border-gray-300 disabled:border-gray-100 disabled:bg-slate-50 text-center font-mono font-bold text-xs text-slate-900 tabular-nums outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                                                    />
                                                </td>

                                                {/* Editable Unit Price (Silent Below-Cost Guard!) */}
                                                <td className="py-2 px-2 text-center">
                                                    <div className="flex flex-col items-center gap-0.5">
                                                        <input
                                                            ref={el => {
                                                                priceInputRefs.current[row.rowId] = el
                                                            }}
                                                            type="number"
                                                            min="0"
                                                            dir="ltr"
                                                            disabled={!row.productId}
                                                            value={row.productId ? row.price : ''}
                                                            onChange={e =>
                                                                updateRowField(row.rowId, {
                                                                    price: Math.max(0, parseFloat(e.target.value) || 0)
                                                                })
                                                            }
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
                                                            className={`w-full h-9 px-2 rounded-lg border text-center font-mono font-bold text-xs tabular-nums outline-none transition-colors ${
                                                                !row.productId
                                                                    ? 'border-gray-100 bg-slate-50 text-slate-400'
                                                                    : bcWarn
                                                                    ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-600'
                                                                    : 'border-gray-300 bg-white text-blue-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
                                                            }`}
                                                        />
                                                        {bcWarn && (
                                                            <span className="text-[9.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 rounded whitespace-nowrap">
                                                                أقل من التكلفة ({bcWarn.landedUnitCostSDG.toLocaleString('en-US')})
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Line Total */}
                                                <td className="py-2 px-3 text-left font-mono font-bold text-xs text-slate-900 tabular-nums whitespace-nowrap">
                                                    {row.productId ? lineTotal.toLocaleString('en-US') : '—'}
                                                </td>

                                                {/* Delete Row */}
                                                <td className="py-2 px-2 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => removeRow(row.rowId)}
                                                        className="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                        title="حذف السطر"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {/* 3. BOTTOM SINGLE-SCREEN PAYMENT & TOTALS GRID (ZERO Popups, ZERO Cheques, ZERO Tax/Freight!) */}
                    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        {/* RIGHT PANEL (lg:col-span-8): Payment Method Presets + Cash Box + Inline Bankk Receipts */}
                        <div className="lg:col-span-8 space-y-3.5">
                            {/* Payment Mode Quick Strip + Notes */}
                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                                    <div className="md:col-span-7">
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                                            نوع السداد (تعبئة سريعة أو إدخال حر أدناه)
                                        </label>
                                        <div className="flex flex-wrap gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => applyQuickPayment('CASH')}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                                                    computedPaymentMethod === 'CASH' && remainingAmount === 0 && finalTotal > 0
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                                                }`}
                                            >
                                                <Banknote size={13} />
                                                <span>نقداً بالكامل</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => applyQuickPayment('BANK')}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                                                    computedPaymentMethod === 'BANK' && remainingAmount === 0 && finalTotal > 0
                                                        ? 'bg-blue-700 text-white border-blue-700'
                                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                                                }`}
                                            >
                                                <Landmark size={13} />
                                                <span>بنكك بالكامل</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => applyQuickPayment('CREDIT')}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                                    computedPaymentMethod === 'CREDIT' && finalTotal > 0
                                                        ? 'bg-amber-600 text-white border-amber-600'
                                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
                                                }`}
                                            >
                                                آجل بالكامل
                                            </button>

                                            {availableCustomerBalance > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => applyQuickPayment('BALANCE')}
                                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                                                        computedPaymentMethod === 'CUSTOMER_BALANCE'
                                                            ? 'bg-teal-600 text-white border-teal-600'
                                                            : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-600 hover:text-white'
                                                    }`}
                                                >
                                                    <Wallet size={13} />
                                                    <span>خصم من الرصيد</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="md:col-span-5">
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            ملحوظات الفاتورة (اختياري)
                                        </label>
                                        <input
                                            type="text"
                                            value={invoiceNotes}
                                            onChange={e => setInvoiceNotes(e.target.value)}
                                            placeholder="أي ملاحظات للتسليم أو الحساب..."
                                            className="w-full h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs text-slate-800 outline-none focus:border-blue-600"
                                        />
                                    </div>
                                </div>

                                {/* Cash Details + Optional Customer Deposit Deduction */}
                                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-gray-100">
                                    <div className={availableCustomerBalance > 0 ? 'md:col-span-7' : 'md:col-span-12'}>
                                        <div className="bg-slate-50/80 border border-gray-200 rounded-xl p-3">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                    <Banknote size={14} className="text-emerald-600" />
                                                    <span>تفاصيل النقد (الكاش)</span>
                                                </span>
                                                {cashAmountNum > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setCashInput('')}
                                                        className="text-[11px] text-rose-600 hover:underline font-semibold"
                                                    >
                                                        تصفير النقد
                                                    </button>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                                                        الخزنة المستلمة
                                                    </label>
                                                    <select
                                                        value={selectedCashAccountId}
                                                        onChange={e => setSelectedCashAccountId(e.target.value)}
                                                        className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                                    >
                                                        {cashAccounts.map(acc => (
                                                            <option key={acc.id} value={acc.id}>
                                                                {acc.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                                                        المبلغ النقدي (ج.س)
                                                    </label>
                                                    <div className="flex items-center gap-1.5">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            dir="ltr"
                                                            value={cashInput}
                                                            onChange={e => setCashInput(e.target.value)}
                                                            placeholder="0"
                                                            className="w-full h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-emerald-700 tabular-nums outline-none focus:border-emerald-600"
                                                        />
                                                        {remainingAmount > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setCashInput(String(cashAmountNum + remainingAmount))
                                                                }
                                                                className="h-9 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-semibold shrink-0 transition-colors"
                                                                title="تعبئة المتبقي نقداً"
                                                            >
                                                                المتبقي
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {availableCustomerBalance > 0 && (
                                        <div className="md:col-span-5">
                                            <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3 h-full flex flex-col justify-between">
                                                <div className="flex items-center justify-between mb-1.5">
                                                    <span className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
                                                        <Wallet size={14} className="text-teal-600" />
                                                        <span>خصم من رصيد الزبون</span>
                                                    </span>
                                                    <span className="text-[10.5px] font-mono font-bold text-teal-700">
                                                        المتاح: {availableCustomerBalance.toLocaleString('en-US')}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max={availableCustomerBalance}
                                                        dir="ltr"
                                                        value={balanceDeductInput}
                                                        onChange={e => setBalanceDeductInput(e.target.value)}
                                                        placeholder="0"
                                                        className="w-full h-9 px-3 rounded-lg border border-teal-300 bg-white text-xs font-mono font-bold text-teal-800 tabular-nums outline-none focus:border-teal-600"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setBalanceDeductInput(
                                                                String(
                                                                    Math.min(
                                                                        availableCustomerBalance,
                                                                        balanceAmountNum + remainingAmount
                                                                    )
                                                                )
                                                            )
                                                        }
                                                        className="h-9 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold shrink-0 transition-colors"
                                                    >
                                                        خصم
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Inline Bankk / Fawry / Direct-to-Supplier Receipts Table */}
                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Landmark size={15} className="text-blue-700" />
                                        <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                                            تفاصيل السدادات البنكية (بنكك / فوري / تحويل لمورد)
                                        </h3>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md tabular-nums">
                                            جملة بنكك: {bankAmountNum.toLocaleString('en-US')} ج.س
                                        </span>
                                        <button
                                            type="button"
                                            onClick={addBankRow}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 text-xs font-semibold transition-colors"
                                        >
                                            <Plus size={13} />
                                            <span>إشعار إضافي</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-right border-collapse min-w-[660px] text-xs">
                                        <thead>
                                            <tr className="bg-slate-50 border-y border-gray-200 text-[11px] font-semibold text-slate-600">
                                                <th className="py-2 px-2 w-40">رقم الإشعار</th>
                                                <th className="py-2 px-2 w-28">الوجهة</th>
                                                <th className="py-2 px-2">البنك / المورد المستفيد</th>
                                                <th className="py-2 px-2 w-32">اسم المُرسِل</th>
                                                <th className="py-2 px-2 w-32 text-center">المبلغ (ج.س)</th>
                                                <th className="py-2 px-1 w-9"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {bankTransfers.map(tr => {
                                                const st = receiptChecks[tr.id]
                                                const isDup = Boolean(st?.isDuplicate || st?.intraDuplicate)
                                                return (
                                                    <tr key={tr.id} className={isDup ? 'bg-rose-50/50' : ''}>
                                                        {/* Receipt Ref + Live 5-Digit Verification */}
                                                        <td className="py-2 px-2 align-top">
                                                            <input
                                                                type="text"
                                                                dir="ltr"
                                                                value={tr.bankRef}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, { bankRef: e.target.value })
                                                                }
                                                                placeholder="رقم الإشعار..."
                                                                className={`w-full h-8 px-2 rounded-lg border font-mono text-xs text-right outline-none ${
                                                                    isDup
                                                                        ? 'border-rose-400 bg-rose-50 text-rose-800 font-bold'
                                                                        : st?.validFormat && !st?.checking
                                                                        ? 'border-emerald-300 bg-emerald-50/30 text-slate-900'
                                                                        : 'border-gray-300 bg-white text-slate-900 focus:border-blue-600'
                                                                }`}
                                                            />
                                                            {st?.checking && (
                                                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                                                    جاري الفحص...
                                                                </span>
                                                            )}
                                                            {!st?.checking && isDup && (
                                                                <span className="text-[10px] font-bold text-rose-700 mt-0.5 flex items-center gap-1">
                                                                    <ShieldAlert size={11} />
                                                                    <span>
                                                                        {st?.intraDuplicate
                                                                            ? 'مكرر بنفس الفاتورة!'
                                                                            : `مكرر اليوم (فاتورة #${st?.existingReceipt?.invoiceNumber || '-'})`}
                                                                    </span>
                                                                </span>
                                                            )}
                                                            {!st?.checking && !isDup && st?.validFormat && (
                                                                <span className="text-[10px] font-semibold text-emerald-700 mt-0.5 flex items-center gap-1">
                                                                    <ShieldCheck size={11} />
                                                                    <span>إشعار سليم ({st.normalizedRef})</span>
                                                                </span>
                                                            )}
                                                        </td>

                                                        {/* Destination: Company vs Direct-to-Supplier */}
                                                        <td className="py-2 px-2 align-top">
                                                            <select
                                                                value={tr.destinationType}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, {
                                                                        destinationType: e.target.value as
                                                                            | 'COMPANY'
                                                                            | 'SUPPLIER',
                                                                        supplierId: ''
                                                                    })
                                                                }
                                                                className={`w-full h-8 px-1.5 rounded-lg border text-[11px] font-semibold outline-none ${
                                                                    tr.destinationType === 'SUPPLIER'
                                                                        ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                                                        : 'bg-white border-gray-300 text-slate-800'
                                                                }`}
                                                            >
                                                                <option value="COMPANY">حسابنا</option>
                                                                <option value="SUPPLIER">لحساب مورد</option>
                                                            </select>
                                                        </td>

                                                        {/* Bank or Supplier Picker */}
                                                        <td className="py-2 px-2 align-top space-y-1">
                                                            {tr.destinationType === 'SUPPLIER' ? (
                                                                <select
                                                                    value={tr.supplierId}
                                                                    onChange={e =>
                                                                        updateBankRow(tr.id, {
                                                                            supplierId: e.target.value
                                                                        })
                                                                    }
                                                                    className="w-full h-8 px-2 rounded-lg border border-indigo-300 bg-indigo-50/40 text-xs font-semibold text-indigo-950 outline-none"
                                                                >
                                                                    <option value="">-- اختر المورد المستفيد --</option>
                                                                    {registeredSuppliers.map(s => (
                                                                        <option key={s.id} value={s.id}>
                                                                            {s.name}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            ) : (
                                                                <>
                                                                    <select
                                                                        value={tr.bankName}
                                                                        onChange={e =>
                                                                            updateBankRow(tr.id, {
                                                                                bankName: e.target.value
                                                                            })
                                                                        }
                                                                        className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                                                    >
                                                                        {POPULAR_BANKS.map(b => (
                                                                            <option key={b} value={b}>
                                                                                {b}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                    {tr.bankName === 'أخرى (تحديد يدوي)' && (
                                                                        <input
                                                                            type="text"
                                                                            value={tr.customBankName}
                                                                            onChange={e =>
                                                                                updateBankRow(tr.id, {
                                                                                    customBankName: e.target.value
                                                                                })
                                                                            }
                                                                            placeholder="اكتب اسم البنك..."
                                                                            className="w-full h-7 px-2 rounded border border-gray-300 text-xs outline-none"
                                                                        />
                                                                    )}
                                                                </>
                                                            )}
                                                        </td>

                                                        {/* Sender Name */}
                                                        <td className="py-2 px-2 align-top">
                                                            <input
                                                                type="text"
                                                                value={tr.sender}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, { sender: e.target.value })
                                                                }
                                                                placeholder="اختياري..."
                                                                className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white text-xs text-slate-800 outline-none focus:border-blue-600"
                                                            />
                                                        </td>

                                                        {/* Amount */}
                                                        <td className="py-2 px-2 align-top">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                dir="ltr"
                                                                value={tr.amount}
                                                                onChange={e =>
                                                                    updateBankRow(tr.id, { amount: e.target.value })
                                                                }
                                                                placeholder="0"
                                                                className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white text-center font-mono font-bold text-xs text-blue-800 tabular-nums outline-none focus:border-blue-600"
                                                            />
                                                        </td>

                                                        {/* Delete Row */}
                                                        <td className="py-2 px-1 align-top text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeBankRow(tr.id)}
                                                                className="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                                title="حذف الإشعار"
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
                            </div>

                            {/* Dynamic Credit Pricing Mode Strip (Visible ONLY when there is an unpaid balance!) */}
                            {remainingAmount > 0 && finalTotal > 0 && (
                                <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                                    <div>
                                        <span className="font-bold text-amber-950 block">
                                            سياسة تسعير المتبقي الآجل ({remainingAmount.toLocaleString('en-US')} ج.س):
                                        </span>
                                        <span className="text-[11px] text-amber-800">
                                            حدد هل المبلغ الآجل ثابت بالجنيه أم يتحرك مع سعر الصرف أو سعر الصنف يوم السداد.
                                        </span>
                                    </div>
                                    <select
                                        value={creditPricingMode}
                                        onChange={e => setCreditPricingMode(e.target.value as any)}
                                        className="h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-bold text-amber-950 outline-none shrink-0"
                                    >
                                        <option value="FIXED">ثابت بالجنيه السوداني</option>
                                        <option value="FLOATING_USD">متحرك بسعر الدولار يوم السداد</option>
                                        <option value="FLOATING_AED">متحرك بسعر الدرهم يوم السداد</option>
                                        <option value="FLOATING_ITEM_PRICE">متحرك بسعر الصنف يوم السداد</option>
                                    </select>
                                </div>
                            )}
                        </div>

                        {/* LEFT PANEL (lg:col-span-4): Clean Financial Summary + Primary Action Stack */}
                        <aside className="lg:col-span-4 space-y-3">
                            <div className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3">
                                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                                    ملخص الفاتورة والسداد
                                </h3>

                                <div className="space-y-2.5 text-xs">
                                    {/* إجمالي الفاتورة */}
                                    <div className="flex items-center justify-between">
                                        <span className="text-slate-600 font-semibold">إجمالي الفاتورة</span>
                                        <span className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                                            {subtotal.toLocaleString('en-US')}{' '}
                                            <span className="text-[10px] font-sans text-slate-400">ج.س</span>
                                        </span>
                                    </div>

                                    {/* الخصم */}
                                    <div className="flex items-center justify-between gap-3">
                                        <label className="text-slate-600 font-semibold shrink-0">الخصم</label>
                                        <input
                                            type="number"
                                            min="0"
                                            dir="ltr"
                                            value={discount}
                                            onChange={e => setDiscount(e.target.value)}
                                            placeholder="0"
                                            className="w-32 h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-left font-mono font-bold text-xs text-slate-900 tabular-nums outline-none focus:border-blue-600"
                                        />
                                    </div>

                                    <div className="border-t border-gray-200 pt-2.5">
                                        {/* الإجمالي المطلوب */}
                                        <div className="flex items-baseline justify-between">
                                            <span className="text-slate-900 font-bold text-sm">الإجمالي المطلوب</span>
                                            <div className="text-left">
                                                <div className="font-mono font-bold text-xl text-blue-700 tabular-nums leading-tight">
                                                    {finalTotal.toLocaleString('en-US')}{' '}
                                                    <span className="text-xs font-sans font-semibold text-slate-500">
                                                        ج.س
                                                    </span>
                                                </div>
                                                {exchangeRate > 0 && finalTotal > 0 && (
                                                    <div
                                                        dir="ltr"
                                                        className="text-[11px] font-mono text-slate-400 tabular-nums"
                                                    >
                                                        ≈ $
                                                        {(finalTotal / exchangeRate).toLocaleString('en-US', {
                                                            minimumFractionDigits: 2,
                                                            maximumFractionDigits: 2
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* إجمالي السداد */}
                                    <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                                        <span className="font-bold text-emerald-900">إجمالي السداد المستلم</span>
                                        <span className="font-mono font-bold text-base text-emerald-700 tabular-nums">
                                            {effectivePaidAmount.toLocaleString('en-US')}{' '}
                                            <span className="text-[10px] font-sans">ج.س</span>
                                        </span>
                                    </div>

                                    {/* المتبقي (آجل) أو خالص السداد */}
                                    {finalTotal > 0 && (
                                        <div
                                            className={`flex items-center justify-between rounded-lg px-3 py-2 border ${
                                                remainingAmount > 0
                                                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                                                    : 'bg-slate-50 border-gray-200 text-slate-700'
                                            }`}
                                        >
                                            <span className="font-bold">
                                                {remainingAmount > 0 ? 'المتبقي (آجل)' : 'حالة السداد'}
                                            </span>
                                            {remainingAmount > 0 ? (
                                                <span className="font-mono font-bold text-base text-amber-800 tabular-nums">
                                                    {remainingAmount.toLocaleString('en-US')}{' '}
                                                    <span className="text-[10px] font-sans">ج.س</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                                    <CheckCircle size={13} />
                                                    <span>خالص السداد</span>
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {overpaymentSurplus > 0 && (
                                        <div className="text-[11px] bg-blue-50 border border-blue-200 text-blue-800 rounded-lg px-3 py-1.5 font-semibold">
                                            فائض سداد (+{overpaymentSurplus.toLocaleString('en-US')} ج.س){' '}
                                            {selectedCustomerId
                                                ? 'سيُرحّل تلقائياً كرصيد أمانة للزبون.'
                                                : '— اختر زبوناً مسجلاً لترحيل الفائض لحسابه.'}
                                        </div>
                                    )}
                                </div>

                                {/* Silent Below-Cost Sales Guard Alert (Appears ONLY when triggered!) */}
                                {belowCostList.length > 0 && (
                                    <div
                                        className={`rounded-lg p-3 border text-[11px] space-y-1.5 ${
                                            canSellBelowCost
                                                ? 'bg-amber-50 border-amber-300 text-amber-950'
                                                : 'bg-rose-50 border-rose-300 text-rose-900'
                                        }`}
                                    >
                                        <div className="flex items-start gap-1.5 font-bold">
                                            <AlertTriangle
                                                size={14}
                                                className={
                                                    canSellBelowCost
                                                        ? 'text-amber-600 shrink-0 mt-0.5'
                                                        : 'text-rose-600 shrink-0 mt-0.5'
                                                }
                                            />
                                            <span>
                                                {canSellBelowCost
                                                    ? `تحذير تكلفة: ${belowCostList.length} صنف أقل من التكلفة الحقيقية (فارق ${totalBelowCostLoss.toLocaleString('en-US')} ج.س)`
                                                    : `محظور: يوجد ${belowCostList.length} صنف بسعر أقل من التكلفة ولا تملك صلاحية البيع بالخسارة.`}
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
                                                <span>أوافق كمدير على البيع بأقل من التكلفة وتوثيقه</span>
                                            </label>
                                        )}
                                    </div>
                                )}

                                {/* Blocking Duplicate Bank Receipt Alert */}
                                {(hasBlockingDuplicateReceipt || serverDuplicateError) && (
                                    <div className="rounded-lg p-3 bg-rose-50 border border-rose-300 text-rose-900 text-[11px] font-semibold flex items-start gap-1.5">
                                        <ShieldAlert size={15} className="text-rose-600 shrink-0 mt-0.5" />
                                        <span>
                                            {serverDuplicateError?.error ||
                                                'يوجد رقم إشعار بنكي مكرر بنفس اليوم — لا يمكن الحفظ قبل تصحيحه.'}
                                        </span>
                                    </div>
                                )}

                                {/* Primary Action Buttons Stack (Exact Clarity of Classic Accounting Voucher) */}
                                <div className="space-y-2 pt-1">
                                    <Button
                                        type="button"
                                        variant="primary"
                                        onClick={() => handleSubmit('PRINT')}
                                        disabled={
                                            saving ||
                                            validItems.length === 0 ||
                                            hasBlockingDuplicateReceipt ||
                                            hasBelowCostBlock
                                        }
                                        className="w-full h-11 text-sm font-bold flex items-center justify-center gap-2"
                                    >
                                        {saving && savingMode === 'PRINT' ? (
                                            <Loader2 size={15} className="animate-spin" />
                                        ) : (
                                            <Printer size={15} />
                                        )}
                                        <span>حفظ وطباعة A4</span>
                                        <kbd className="hidden sm:inline-block text-[10px] font-mono bg-white/20 px-1.5 py-0.5 rounded">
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
                                            hasBelowCostBlock
                                        }
                                        className="w-full h-10 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white flex items-center justify-center gap-2"
                                    >
                                        {saving && savingMode === 'SAVE' ? (
                                            <Loader2 size={14} className="animate-spin" />
                                        ) : (
                                            <Save size={14} />
                                        )}
                                        <span>حفظ الفاتورة</span>
                                    </Button>

                                    <div className="grid grid-cols-2 gap-2">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => handleSubmit('QUOTATION')}
                                            disabled={saving || validItems.length === 0}
                                            className="h-9 text-xs font-semibold flex items-center justify-center gap-1.5"
                                        >
                                            <FileText size={13} />
                                            <span>عرض سعر</span>
                                        </Button>

                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={() => handleResetVoucher(true)}
                                            disabled={saving}
                                            className="h-9 text-xs font-semibold flex items-center justify-center gap-1.5"
                                        >
                                            <RotateCcw size={13} />
                                            <span>جديد</span>
                                        </Button>
                                    </div>

                                    <Link
                                        href="/sales"
                                        className="w-full h-9 rounded-lg border border-gray-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                                    >
                                        <ArrowLeft size={13} />
                                        <span>خروج إلى سجل المبيعات</span>
                                    </Link>
                                </div>
                            </div>
                        </aside>
                    </section>
                </div>
            </main>

            {/* Inline Quick-Add Customer Modal (إضافة زبون جديد بدون مغادرة الشاشة) */}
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
