'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    ArrowLeft, Plus, Trash2, Search, Minus, FileText,
    Calendar, User, Eye, EyeOff, X, Check, CreditCard,
    Building2, RefreshCw, ShoppingCart, UserCheck, AlertTriangle,
    Wifi, WifiOff, UploadCloud, Printer, CheckCircle, Zap, Banknote, Wallet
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
import { getUnitWeightKg } from '@/lib/tonnage'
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
    transportCostUSD?: number | null
    categoryId: number
    branchId?: number
    branch?: { id: number; name: string; code: string }
    category?: Category
}

interface CartItem {
    productId: number
    sku?: string | null
    name: string
    price: number
    purchasePriceUSD: number
    quantity: number
    weight: number
    thickness?: number | null
    transportCostUSD?: number | null
    sellingPricePerTonUSD?: number
    dispatchBranchId?: number
}

interface BankTransferRow {
    id: number
    bankName: string
    customBankName: string
    bankRef: string
    amount: string
    sender?: string
    recipient?: string
    destinationType?: 'COMPANY' | 'SUPPLIER'
    supplierId?: string
}

export default function NewSale() {
    const router = useRouter()
    const [products, setProducts] = useState<Product[]>([])
    const [allBranchProducts, setAllBranchProducts] = useState<Product[]>([])
    const [categories, setCategories] = useState<Category[]>([])
    const [cart, setCart] = useState<CartItem[]>([])
    const [customer, setCustomer] = useState('')
    const [loading, setLoading] = useState(false)
    const [showMargins, setShowMargins] = useState(false)
    const [customerMenuOpen, setCustomerMenuOpen] = useState(false)
    const customerDropdownRef = useRef<HTMLDivElement>(null)

    const getTodayLocal = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [createdAt, setCreatedAt] = useState(getTodayLocal())
    const [activeCategory, setActiveCategory] = useState<string>('')
    const [searchTerm, setSearchTerm] = useState('')
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [aedExchangeRate, setAedExchangeRate] = useState<number>(0)
    const [branches, setBranches] = useState<any[]>([])
    const [dispatchBranchId, setDispatchBranchId] = useState<string>('')
    const [activeBranchId, setActiveBranchId] = useState<number>(1)
    const [registeredCustomers, setRegisteredCustomers] = useState<any[]>([])
    const [registeredSuppliers, setRegisteredSuppliers] = useState<any[]>([])
    const [selectedCustomerId, setSelectedCustomerId] = useState<string>('')

    // Offline Mode States
    const [isOnline, setIsOnline] = useState<boolean>(true)
    const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0)
    const [offlineSavedSale, setOfflineSavedSale] = useState<any | null>(null)
    const [showOfflineSuccessModal, setShowOfflineSuccessModal] = useState<boolean>(false)
    const [showCheckoutModal, setShowCheckoutModal] = useState<boolean>(false)
    const [canSellBelowCost, setCanSellBelowCost] = useState<boolean>(false)
    const [confirmBelowCost, setConfirmBelowCost] = useState<boolean>(false)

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
            fetch('/api/products', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/categories', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/customers', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/auth/me', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/products?allBranches=true', { cache: 'no-store' }).then(res => res.json()).catch(() => null),
            fetch('/api/suppliers', { cache: 'no-store' }).then(res => res.json()).catch(() => null)
        ]).then(([productsData, categoriesData, exchangeRateData, branchesData, customersData, userData, crossBranchData, suppliersData]) => {
            if (Array.isArray(suppliersData)) {
                setRegisteredSuppliers(suppliersData)
            }
            if (Array.isArray(crossBranchData)) {
                setAllBranchProducts(crossBranchData)
            }
            if (Array.isArray(productsData) && productsData.length > 0) {
                setProducts(productsData)
                // Cache locally for offline use
                cacheCatalogData({
                    products: productsData,
                    categories: Array.isArray(categoriesData) ? categoriesData : [],
                    customers: Array.isArray(customersData) ? customersData : [],
                    branches: Array.isArray(branchesData) ? branchesData : [],
                    exchangeRate: exchangeRateData?.rate || 0
                })
            } else {
                // Fallback to offline cache
                const cached = getCachedCatalog()
                if (cached.products.length > 0) {
                    setProducts(cached.products)
                }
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

            const getCookie = (name: string) => {
                if (typeof document === 'undefined') return null;
                const value = `; ${document.cookie}`;
                const parts = value.split(`; ${name}=`);
                if (parts.length === 2) return parts.pop()?.split(';').shift();
                return null;
            }
            if (userData) {
                setCanSellBelowCost(
                    String(userData.role || '').toUpperCase() === 'ADMIN' ||
                        Boolean(userData.permissions?.canSellBelowCost)
                )
            }
            const activeBranchCookie = getCookie('active_branch_id')
            let currentBranchId = 1
            if (activeBranchCookie && !isNaN(parseInt(activeBranchCookie))) {
                currentBranchId = parseInt(activeBranchCookie)
            } else if (userData && userData.branchId) {
                currentBranchId = userData.branchId
            }
            setActiveBranchId(currentBranchId)
            setDispatchBranchId(currentBranchId.toString())

            if (exchangeRateData && exchangeRateData.rate > 0) {
                setExchangeRate(exchangeRateData.rate)
            } else {
                const cached = getCachedCatalog()
                if (cached.exchangeRate > 0) setExchangeRate(cached.exchangeRate)
            }
            if (exchangeRateData && exchangeRateData.aedRate > 0) {
                setAedExchangeRate(exchangeRateData.aedRate)
            }

            const activeCategoriesData = Array.isArray(categoriesData) ? categoriesData : getCachedCatalog().categories
            if (Array.isArray(activeCategoriesData)) {
                const hiddenCategories = ['قطاعات', 'مسطحات', 'مواسير', 'سيخ']
                let visibleCategories = activeCategoriesData.filter((cat: Category) => !hiddenCategories.includes(cat.name))

                const uniqueMap = new Map()
                visibleCategories.forEach(cat => {
                    if (!uniqueMap.has(cat.name)) {
                        uniqueMap.set(cat.name, cat)
                    }
                })
                visibleCategories = Array.from(uniqueMap.values())
                setCategories(visibleCategories)
            } else {
                setCategories([])
            }
        }).catch(err => {
            console.error('Network fetch failed, loading from offline cache', err)
            const cached = getCachedCatalog()
            if (cached.products.length > 0) setProducts(cached.products)
            if (cached.categories.length > 0) setCategories(cached.categories)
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

    // Click outside to close customer dropdown
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (customerDropdownRef.current && !customerDropdownRef.current.contains(event.target as Node)) {
                setCustomerMenuOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    // Multi-term fast search & intelligent sorting
    const filteredProducts = useMemo(() => {
        let filtered = products

        if (activeCategory) {
            filtered = filtered.filter(p => p.category?.name === activeCategory)
        }

        if (searchTerm.trim()) {
            const terms = searchTerm.toLowerCase().trim().split(/\s+/)
            filtered = filtered.filter(p => {
                const nameLower = p.name.toLowerCase()
                const typeLower = (p.type || '').toLowerCase()
                const catLower = (p.category?.name || '').toLowerCase()
                const thicknessStr = p.thickness ? `${p.thickness}` : ''
                return terms.every(term =>
                    nameLower.includes(term) ||
                    typeLower.includes(term) ||
                    catLower.includes(term) ||
                    thicknessStr.includes(term)
                )
            })
        }

        return filtered.sort((a, b) => {
            const getDimensionsMultiplier = (name: string) => {
                const numbers = name.match(/\d+(\.\d+)?/g)
                if (!numbers || numbers.length === 0) return 0
                return numbers.reduce((acc, val) => acc * parseFloat(val), 1)
            }

            const dimA = getDimensionsMultiplier(a.name)
            const dimB = getDimensionsMultiplier(b.name)

            if (dimA !== dimB) return dimB - dimA

            const thickA = a.thickness || 0
            const thickB = b.thickness || 0
            if (thickA !== thickB) return thickB - thickA

            return b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' })
        })
    }, [products, activeCategory, searchTerm])

    // Helper to look up stock for a product across all 3 branches (السوق، الإشلاق، الغابات)
    const getProductBranchStocks = (product: { sku?: string | null; name: string }) => {
        if (!allBranchProducts.length) return []
        return branches.map(b => {
            const match = allBranchProducts.find(ap =>
                ap.branchId === b.id &&
                ((product.sku && ap.sku === product.sku) || ap.name === product.name)
            )
            return {
                branchId: b.id,
                branchName: b.name,
                shortName: b.name.replace('فرع ', ''),
                quantity: match ? match.quantity : 0
            }
        })
    }

    const addToCart = (product: Product) => {
        const defaultBranch = parseInt(dispatchBranchId) || activeBranchId
        // If out of stock in default branch, automatically pick the branch where stock is available!
        let chosenDispatchBranchId = defaultBranch
        const branchStocks = getProductBranchStocks(product)
        const defaultBranchStock = branchStocks.find(bs => bs.branchId === defaultBranch)?.quantity ?? product.quantity
        if (defaultBranchStock <= 0 && branchStocks.length > 0) {
            const bestAlt = [...branchStocks].sort((a, b) => b.quantity - a.quantity)[0]
            if (bestAlt && bestAlt.quantity > 0) {
                chosenDispatchBranchId = bestAlt.branchId
            }
        }

        setCart(prev => {
            const existing = prev.find(item => item.productId === product.id)
            if (existing) {
                return prev.map(item => item.productId === product.id
                    ? { ...item, quantity: item.quantity + 1 }
                    : item
                )
            }
            return [...prev, {
                productId: product.id,
                sku: product.sku,
                name: product.name,
                price: product.price,
                purchasePriceUSD: product.purchasePriceUSD || 0,
                transportCostUSD: product.transportCostUSD || 15,
                quantity: 1,
                weight: product.weightPerUnit,
                thickness: product.thickness,
                sellingPricePerTonUSD: product.category?.sellingPricePerTonUSD || 0,
                dispatchBranchId: chosenDispatchBranchId
            }]
        })
    }

    const updateItemDispatchBranch = (productId: number, targetBranchId: number) => {
        setCart(prev => prev.map(item =>
            item.productId === productId ? { ...item, dispatchBranchId: targetBranchId } : item
        ))
    }

    const removeFromCart = (id: number) => {
        setCart(prev => prev.filter(item => item.productId !== id))
    }

    const updateQuantity = (id: number, qty: number) => {
        if (qty < 0) return
        if (qty === 0) {
            setCart(prev => prev.map(item => item.productId === id ? { ...item, quantity: 0 } : item))
            return
        }
        setCart(prev => prev.map(item => item.productId === id ? { ...item, quantity: qty } : item))
    }

    const updatePrice = (id: number, price: number) => {
        if (price < 0) return
        setCart(prev => prev.map(item => item.productId === id ? { ...item, price: price } : item))
    }

    const clearCart = () => {
        if (cart.length === 0) return
        if (confirm('هل أنت متأكد من تفريغ سلة المشتريات بالكامل؟')) {
            setCart([])
        }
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
        'مصرف الشارقة الإسلامي',
        'أخرى (تحديد يدوي)'
    ]

    const [discount, setDiscount] = useState<string>('')
    const [paidAmountInput, setPaidAmountInput] = useState<string>('')
    const [balanceDeductInput, setBalanceDeductInput] = useState<string>('')
    const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK' | 'CREDIT' | 'CHEQUE' | 'MULTIPLE' | 'CUSTOMER_BALANCE'>('CASH')
    const [splitCash, setSplitCash] = useState<string>('')
    const [splitBank, setSplitBank] = useState<string>('')
    const [splitCheque, setSplitCheque] = useState<string>('')
    const [splitBalance, setSplitBalance] = useState<string>('')

    const [currency, setCurrency] = useState<'SDG' | 'USD' | 'AED'>('SDG')
    const [currencyRate, setCurrencyRate] = useState<string>('1')
    const [creditPricingMode, setCreditPricingMode] = useState<'FIXED' | 'FLOATING_USD' | 'FLOATING_AED' | 'FLOATING_ITEM_PRICE'>('FIXED')

    const [bankTransfers, setBankTransfers] = useState<BankTransferRow[]>([
        { id: 1, bankName: 'بنك الخرطوم (بنكك)', customBankName: '', bankRef: '', amount: '', sender: '', recipient: '', destinationType: 'COMPANY', supplierId: '' }
    ])
    const [receiptChecks, setReceiptChecks] = useState<Record<number, {
        checking?: boolean
        validFormat?: boolean
        isDuplicate?: boolean
        intraDuplicate?: boolean
        usedOnDifferentDay?: boolean
        previousDayReceipt?: any
        normalizedRef?: string
        receiptDate?: string
        matchType?: string
        existingReceipt?: any
    }>>({})
    const [serverDuplicateError, setServerDuplicateError] = useState<any | null>(null)

    const normalizeClientRef = (val: string) => {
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

    // Live Debounced Same-Day Last-5-Digits Bank Receipt Check
    useEffect(() => {
        if (paymentMethod !== 'BANK' && paymentMethod !== 'MULTIPLE') return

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
                    const bName = t.bankName === 'أخرى (تحديد يدوي)' ? (t.customBankName || 'أخرى') : t.bankName
                    const res = await fetch(
                        `/api/bank-receipts/check?ref=${encodeURIComponent(t.bankRef)}&bank=${encodeURIComponent(bName)}&date=${encodeURIComponent(createdAt)}`,
                        { cache: 'no-store' }
                    )
                    const data = await res.json()
                    if (res.ok) {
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
                                matchType: data.matchType,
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
    }, [bankTransfers, paymentMethod, isOnline, createdAt])

    const totalBankTransfers = bankTransfers.reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0)

    const hasBlockingDuplicateReceipt = useMemo(() => {
        if (paymentMethod !== 'BANK' && !(paymentMethod === 'MULTIPLE' && ((parseFloat(splitBank) || 0) > 0 || totalBankTransfers > 0))) {
            return false
        }
        return bankTransfers.some(t => {
            const st = receiptChecks[t.id]
            return Boolean(st?.isDuplicate || st?.intraDuplicate)
        })
    }, [bankTransfers, receiptChecks, paymentMethod, splitBank, totalBankTransfers])

    const addBankTransfer = () => {
        setBankTransfers(prev => [
            ...prev,
            { id: Date.now(), bankName: 'بنك الخرطوم (بنكك)', customBankName: '', bankRef: '', amount: '', sender: '', recipient: '', destinationType: 'COMPANY', supplierId: '' }
        ])
    }

    const removeBankTransfer = (id: number) => {
        if (bankTransfers.length <= 1) return
        setBankTransfers(prev => prev.filter(t => t.id !== id))
    }

    const updateBankTransfer = (id: number, field: keyof BankTransferRow, value: string) => {
        setBankTransfers(prev => prev.map(t => t.id === id ? { ...t, [field]: value } : t))
    }

    const [chequeNumber, setChequeNumber] = useState<string>('')
    const [chequeBank, setChequeBank] = useState<string>('')
    const [chequeSender, setChequeSender] = useState<string>('')
    const [chequeRecipient, setChequeRecipient] = useState<string>('')

    const totalWeight = cart.reduce((sum, item) => sum + (item.weight * (item.quantity || 0)), 0)
    const totalWeightKg = totalWeight
    const totalWeightTons = totalWeightKg > 0 ? (totalWeightKg / 1000) : 0
    const totalUnits = cart.reduce((sum, item) => sum + (item.quantity || 0), 0)

    // Keyboard shortcuts: F9 opens Checkout Modal, Escape closes it
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'F9') {
                e.preventDefault()
                if (cart.length > 0) {
                    setShowCheckoutModal(true)
                }
            } else if (e.key === 'Escape' && showCheckoutModal) {
                setShowCheckoutModal(false)
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [cart.length, showCheckoutModal])

    // Summary of pickup branches across cart items
    const pickupBranchSummary = useMemo(() => {
        const defaultBId = parseInt(dispatchBranchId) || activeBranchId
        const map = new Map<number, { branchId: number; branchName: string; shortName: string; itemCount: number; isExternal: boolean }>()
        cart.forEach(item => {
            const bId = item.dispatchBranchId || defaultBId
            const existing = map.get(bId)
            if (existing) {
                existing.itemCount += 1
            } else {
                const br = branches.find(b => b.id === bId)
                const bName = br?.name || `فرع #${bId}`
                map.set(bId, {
                    branchId: bId,
                    branchName: bName,
                    shortName: bName.replace('فرع ', ''),
                    itemCount: 1,
                    isExternal: bId !== activeBranchId
                })
            }
        })
        return Array.from(map.values())
    }, [cart, branches, dispatchBranchId, activeBranchId])

    const selectedCustomer = useMemo(() => {
        if (!selectedCustomerId) return null
        return registeredCustomers.find(c => c.id === parseInt(selectedCustomerId)) || null
    }, [registeredCustomers, selectedCustomerId])

    // Filtered registered customers for autocomplete combobox
    const filteredCustomers = useMemo(() => {
        if (!customer.trim()) return registeredCustomers.slice(0, 8)
        const q = customer.toLowerCase().trim()
        return registeredCustomers.filter(c =>
            c.name.toLowerCase().includes(q) ||
            (c.phone && c.phone.includes(q)) ||
            (c.company && c.company.toLowerCase().includes(q))
        ).slice(0, 10)
    }, [registeredCustomers, customer])

    // Round subtotal explicitly
    const subtotal = cart.reduce((sum, item) => sum + Math.round(item.price * (item.quantity || 0)), 0)
    const finalTotal = Math.max(0, Math.round(subtotal - (parseFloat(discount) || 0)))

    // Real-Time Below-Cost Guard: detects items priced (after invoice discount) below true landed WAC cost
    const belowCostMap = useMemo(() => {
        const map = new Map<
            number,
            {
                productId: number
                name: string
                netUnitPrice: number
                landedUnitCostSDG: number
                lossPerUnitSDG: number
                totalLossSDG: number
            }
        >()
        if (exchangeRate <= 0 || cart.length === 0) return map
        const discountVal = parseFloat(discount) || 0
        const discountRatio = subtotal > 0 && discountVal > 0 ? Math.min(1, discountVal / subtotal) : 0
        for (const item of cart) {
            const origProd = products.find(p => p.id === item.productId)
            const costInfo = computeProductLandedCost(origProd || item, exchangeRate)
            if (!costInfo.hasValidCost || costInfo.landedUnitCostSDG <= 0) continue
            const netUnitPrice = Math.round((item.price || 0) * (1 - discountRatio))
            if (netUnitPrice < costInfo.landedUnitCostSDG - 1) {
                const lossPerUnitSDG = costInfo.landedUnitCostSDG - netUnitPrice
                map.set(item.productId, {
                    productId: item.productId,
                    name: item.name,
                    netUnitPrice,
                    landedUnitCostSDG: costInfo.landedUnitCostSDG,
                    lossPerUnitSDG,
                    totalLossSDG: lossPerUnitSDG * (item.quantity || 1)
                })
            }
        }
        return map
    }, [cart, products, discount, subtotal, exchangeRate])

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

    // Authoritative Split & Bank Transfer Calculations
    const availableCustomerBalance = Math.max(0, Math.round(selectedCustomer?.remainingBalance || 0))
    const splitCashNum = Math.max(0, parseFloat(splitCash) || 0)
    const splitBankNum = Math.max(0, parseFloat(splitBank) || 0)
    const splitChequeNum = Math.max(0, parseFloat(splitCheque) || 0)
    const splitBalanceNum = Math.min(availableCustomerBalance, Math.max(0, parseFloat(splitBalance) || 0))
    const directBalanceNum = Math.min(
        finalTotal,
        availableCustomerBalance,
        Math.max(0, Math.round(parseFloat(balanceDeductInput) || 0))
    )
    const hasAnyExplicitTransferAmount = bankTransfers.some(
        t => t.amount.trim() !== '' && !isNaN(parseFloat(t.amount))
    )

    // Reset CUSTOMER_BALANCE mode if customer is cleared or has no available balance
    useEffect(() => {
        if (paymentMethod === 'CUSTOMER_BALANCE' && availableCustomerBalance <= 0) {
            setPaymentMethod('CASH')
            setBalanceDeductInput('')
        }
    }, [paymentMethod, availableCustomerBalance])

    // Actual bank amount paid: explicit receipt amounts ALWAYS take precedence over splitBank!
    const resolvedBankAmount = useMemo(() => {
        if (paymentMethod === 'BANK') {
            if (hasAnyExplicitTransferAmount) return Math.round(totalBankTransfers)
            return bankTransfers.length === 1 ? finalTotal : 0
        }
        if (paymentMethod === 'MULTIPLE') {
            if (hasAnyExplicitTransferAmount) return Math.round(totalBankTransfers)
            return bankTransfers.length === 1 ? Math.round(splitBankNum) : 0
        }
        return 0
    }, [paymentMethod, hasAnyExplicitTransferAmount, totalBankTransfers, bankTransfers.length, finalTotal, splitBankNum])

    // Detect mismatch when user enters a splitBank figure AND explicit receipt amounts that don't match it
    const bankSplitDiff = Math.round(splitBankNum - totalBankTransfers)
    const hasBankSplitMismatch = Boolean(
        paymentMethod === 'MULTIPLE' &&
        splitBankNum > 0 &&
        hasAnyExplicitTransferAmount &&
        bankSplitDiff !== 0
    )

    // Auto-normalize paymentMethod if user chose MULTIPLE but only actually paid via 1 (or 0) method
    const normalizedPaymentMethod = useMemo<'CASH' | 'BANK' | 'CREDIT' | 'CHEQUE' | 'MULTIPLE' | 'CUSTOMER_BALANCE'>(() => {
        if (paymentMethod !== 'MULTIPLE') return paymentMethod
        const activeCount =
            (splitCashNum > 0 ? 1 : 0) +
            (resolvedBankAmount > 0 ? 1 : 0) +
            (splitChequeNum > 0 ? 1 : 0) +
            (splitBalanceNum > 0 ? 1 : 0)
        if (activeCount >= 2) return 'MULTIPLE'
        if (activeCount === 1) {
            if (splitBalanceNum > 0) return 'CUSTOMER_BALANCE'
            if (resolvedBankAmount > 0) return 'BANK'
            if (splitCashNum > 0) return 'CASH'
            return 'CHEQUE'
        }
        return 'CREDIT'
    }, [paymentMethod, splitCashNum, resolvedBankAmount, splitChequeNum, splitBalanceNum])

    // Live effective paid amount based on authoritative values
    const effectivePaidAmount = useMemo(() => {
        if (paymentMethod === 'CASH' || paymentMethod === 'CHEQUE') return finalTotal
        if (paymentMethod === 'BANK') return resolvedBankAmount
        if (paymentMethod === 'CUSTOMER_BALANCE') return directBalanceNum
        if (paymentMethod === 'CREDIT') return Math.max(0, Math.round(parseFloat(paidAmountInput) || 0))
        if (paymentMethod === 'MULTIPLE') {
            return Math.round(splitCashNum + resolvedBankAmount + splitChequeNum + splitBalanceNum)
        }
        return finalTotal
    }, [paymentMethod, finalTotal, resolvedBankAmount, directBalanceNum, paidAmountInput, splitCashNum, splitChequeNum, splitBalanceNum])

    // Calculated remaining amount
    const remainingAmount = useMemo(() => {
        if (paymentMethod === 'CASH' || paymentMethod === 'CHEQUE') return 0
        return Math.max(0, Math.round(finalTotal - effectivePaidAmount))
    }, [paymentMethod, finalTotal, effectivePaidAmount])

    const overpaymentSurplus = useMemo(() => {
        if (finalTotal <= 0) return 0
        if (paymentMethod === 'BANK' || paymentMethod === 'MULTIPLE') {
            return Math.max(0, Math.round(effectivePaidAmount - finalTotal))
        }
        return 0
    }, [paymentMethod, finalTotal, effectivePaidAmount])

    const addBankTransferWithAmount = (prefillAmount?: number) => {
        setBankTransfers(prev => [
            ...prev,
            {
                id: Date.now(),
                bankName: 'بنك الخرطوم (بنكك)',
                customBankName: '',
                bankRef: '',
                amount: prefillAmount && prefillAmount > 0 ? String(Math.round(prefillAmount)) : '',
                sender: '',
                recipient: ''
            }
        ])
    }

    const handleSubmit = async (
        status: 'PAID' | 'QUOTATION' | 'CREDIT' = 'PAID',
        overrideMethod?: 'CASH' | 'BANK' | 'CREDIT' | 'CHEQUE' | 'MULTIPLE' | 'CUSTOMER_BALANCE'
    ) => {
        if (cart.length === 0) return alert('الرجاء إضافة منتجات للسلة أولاً')

        if (status !== 'QUOTATION' && belowCostList.length > 0) {
            if (!canSellBelowCost) {
                alert(
                    `لا تملك صلاحية البيع بأقل من التكلفة الحقيقية!\nالأصناف المخالفة:\n${belowCostList
                        .map(
                            v =>
                                `• ${v.name}: السعر (${v.netUnitPrice.toLocaleString()}) أقل من التكلفة (${v.landedUnitCostSDG.toLocaleString()} ج.س)`
                        )
                        .join('\n')}`
                )
                return
            }
            if (!confirmBelowCost) {
                const ok = confirm(
                    `تنبيه: يوجد ${belowCostList.length} صنف بسعر أقل من التكلفة الحقيقية (خسارة تقديرية ${totalBelowCostLoss.toLocaleString()} ج.س).\n\n${belowCostList
                        .map(v => `• ${v.name}: ${v.netUnitPrice.toLocaleString()} مقابل تكلفة ${v.landedUnitCostSDG.toLocaleString()} ج.س`)
                        .join('\n')}\n\nهل تؤكد الموافقة على إصدار الفاتورة بأقل من التكلفة وتوثيقها في سجل الرقابة؟`
                )
                if (!ok) return
                setConfirmBelowCost(true)
            }
        }

        if (!overrideMethod && status !== 'QUOTATION' && hasBankSplitMismatch) {
            alert(
                `مجموع مبالغ الإشعارات البنكية (${totalBankTransfers.toLocaleString()} ج.س) لا يطابق مبلغ التحويل البنكي المدخل (${splitBankNum.toLocaleString()} ج.س).\nيرجى إضافة إشعار بالفرق أو مطابقة المبلغ أولاً.`
            )
            setShowCheckoutModal(true)
            return
        }

        const requestedMethod = overrideMethod ?? paymentMethod
        setLoading(true)

        let calcCash = 0
        let calcBank = 0
        let calcCheque = 0
        let calcBalance = 0
        let savedPaymentMethod: 'CASH' | 'BANK' | 'CREDIT' | 'CHEQUE' | 'MULTIPLE' | 'CUSTOMER_BALANCE' = requestedMethod

        if (status === 'QUOTATION') {
            calcCash = 0
            calcBank = 0
            calcCheque = 0
            calcBalance = 0
        } else if (requestedMethod === 'CASH') {
            calcCash = finalTotal
        } else if (requestedMethod === 'CHEQUE') {
            calcCheque = finalTotal
        } else if (requestedMethod === 'CUSTOMER_BALANCE') {
            if (!selectedCustomerId || availableCustomerBalance <= 0) {
                setLoading(false)
                alert('يجب اختيار عميل لديه رصيد مودع متاح لاستخدام الخصم من الرصيد!')
                return
            }
            calcBalance = Math.min(finalTotal, availableCustomerBalance, Math.max(0, Math.round(parseFloat(balanceDeductInput) || 0)))
            if (calcBalance <= 0) {
                setLoading(false)
                alert('يرجى إدخال مبلغ صحيح للخصم من رصيد العميل!')
                return
            }
            savedPaymentMethod = 'CUSTOMER_BALANCE'
        } else if (requestedMethod === 'CREDIT') {
            calcCash = Math.max(0, Math.round(parseFloat(paidAmountInput) || 0))
            savedPaymentMethod = 'CREDIT'
        } else if (requestedMethod === 'BANK') {
            calcBank = resolvedBankAmount
        } else if (requestedMethod === 'MULTIPLE') {
            calcCash = Math.round(splitCashNum)
            calcBank = Math.round(resolvedBankAmount)
            calcCheque = Math.round(splitChequeNum)
            calcBalance = Math.round(splitBalanceNum)

            // Auto-normalize when only 1 (or 0) payment method actually has a non-zero amount
            const activeCount =
                (calcCash > 0 ? 1 : 0) +
                (calcBank > 0 ? 1 : 0) +
                (calcCheque > 0 ? 1 : 0) +
                (calcBalance > 0 ? 1 : 0)
            if (activeCount === 1) {
                savedPaymentMethod =
                    calcBalance > 0
                        ? 'CUSTOMER_BALANCE'
                        : calcBank > 0
                        ? 'BANK'
                        : calcCash > 0
                        ? 'CASH'
                        : 'CHEQUE'
            } else if (activeCount === 0) {
                savedPaymentMethod = 'CREDIT'
            } else {
                savedPaymentMethod = 'MULTIPLE'
            }
        }

        const finalPaid = status === 'QUOTATION' ? 0 : Math.round(calcCash + calcBank + calcCheque + calcBalance)
        const finalStatus: 'PAID' | 'QUOTATION' | 'CREDIT' =
            status === 'QUOTATION'
                ? 'QUOTATION'
                : finalPaid >= finalTotal && finalTotal > 0
                ? 'PAID'
                : 'CREDIT'

        const isBankActive =
            status !== 'QUOTATION' &&
            (savedPaymentMethod === 'BANK' || (savedPaymentMethod === 'MULTIPLE' && calcBank > 0))

        if (isBankActive) {
            const missingSupplier = bankTransfers.find(t => t.destinationType === 'SUPPLIER' && !t.supplierId)
            if (missingSupplier) {
                setLoading(false)
                alert('اخترت "تحويل مباشر لحساب مورد" — يرجى تحديد اسم المورد المستفيد أولاً!')
                setShowCheckoutModal(true)
                return
            }
        }

        const activeTransfers = isBankActive
            ? bankTransfers.map(t => {
                const parsedAmt = parseFloat(t.amount)
                const hasAmt = t.amount.trim() !== '' && !isNaN(parsedAmt)
                const isSupplierDest = t.destinationType === 'SUPPLIER' && Boolean(t.supplierId)
                const supObj = isSupplierDest ? registeredSuppliers.find(s => String(s.id) === String(t.supplierId)) : null
                return {
                    bank: t.bankName === 'أخرى (تحديد يدوي)' ? (t.customBankName || 'أخرى') : t.bankName,
                    ref: t.bankRef?.trim() || '',
                    amount: hasAmt ? Math.max(0, Math.round(parsedAmt)) : (!hasAnyExplicitTransferAmount && bankTransfers.length === 1 ? calcBank : 0),
                    sender: t.sender?.trim() || '',
                    recipient: supObj?.name || t.recipient?.trim() || '',
                    destinationType: isSupplierDest ? 'SUPPLIER' : 'COMPANY',
                    supplierId: isSupplierDest ? parseInt(String(t.supplierId), 10) : null,
                    supplierName: supObj?.name || null
                }
            }).filter(t => t.ref || t.amount > 0 || bankTransfers.length === 1)
            : []

        let finalBankName = null
        let finalBankRef = null
        let finalBankSender = activeTransfers.find(t => t.sender)?.sender || null
        let finalBankRecipient = activeTransfers.find(t => t.recipient)?.recipient || null

        if (isBankActive) {
            if (activeTransfers.length === 1) {
                finalBankName = activeTransfers[0].bank
                finalBankRef = activeTransfers[0].ref || null
            } else if (activeTransfers.length > 1) {
                const names = Array.from(new Set(activeTransfers.map(t => t.bank.replace(/\s*\(.*?\)/g, ''))))
                finalBankName = names.join(' + ') + ` (${activeTransfers.length} إشعارات)`
                finalBankRef = activeTransfers.map(t => `${t.bank}: ${t.ref || 'بدون إشعار'} [${t.amount.toLocaleString()} ج.س]`).join(' | ')
            }
        }

        const submitPayload = {
            customer: customer || (status === 'QUOTATION' ? 'عرض سعر' : 'عميل نقدي'),
            customerId: selectedCustomerId ? parseInt(selectedCustomerId) : null,
            items: cart,
            status: finalStatus,
            deliveryStatus: 'PENDING',
            discount: parseFloat(discount) || 0,
            paidAmount: finalPaid,
            paymentMethod: savedPaymentMethod,
            cashAmount: calcCash,
            bankAmount: calcBank,
            chequeAmount: calcCheque,
            balanceAmount: calcBalance,
            currency: currency,
            currencyRate: parseFloat(currencyRate) || 1,
            creditPricingMode: finalStatus === 'CREDIT' ? creditPricingMode : 'FIXED',
            saleExchangeRate: exchangeRate > 0 ? exchangeRate : parseFloat(currencyRate) || 1,
            saleAedRate: aedExchangeRate > 0 ? aedExchangeRate : (currency === 'AED' ? parseFloat(currencyRate) || 0 : 0),
            bankName: finalBankName,
            bankRef: finalBankRef,
            bankTransfers: JSON.stringify(activeTransfers),
            bankSender: finalBankSender,
            bankRecipient: finalBankRecipient,
            chequeNumber: savedPaymentMethod === 'CHEQUE' || (savedPaymentMethod === 'MULTIPLE' && calcCheque > 0) ? (chequeNumber?.trim() || null) : null,
            chequeBank: savedPaymentMethod === 'CHEQUE' || (savedPaymentMethod === 'MULTIPLE' && calcCheque > 0) ? (chequeBank?.trim() || null) : null,
            chequeSender: savedPaymentMethod === 'CHEQUE' || (savedPaymentMethod === 'MULTIPLE' && calcCheque > 0) ? (chequeSender?.trim() || null) : null,
            chequeRecipient: savedPaymentMethod === 'CHEQUE' || (savedPaymentMethod === 'MULTIPLE' && calcCheque > 0) ? (chequeRecipient?.trim() || null) : null,
            createdAt: createdAt,
            dispatchBranchId: dispatchBranchId || null,
            confirmBelowCost: belowCostList.length > 0 && canSellBelowCost ? true : false
        }

        const handleOfflineSave = () => {
            const queued = enqueueOfflineSale(submitPayload)
            setOfflineSavedSale(queued)
            setShowCheckoutModal(false)
            setShowOfflineSuccessModal(true)

            // Locally deduct stock in products state
            setProducts(prev => prev.map(p => {
                const cartItem = cart.find(c => c.productId === p.id)
                if (cartItem) {
                    return { ...p, quantity: Math.max(0, p.quantity - cartItem.quantity) }
                }
                return p
            }))

            // Reset cart and customer for next transaction
            setCart([])
            setCustomer('')
            setSelectedCustomerId('')
            setDiscount('')
            setBankTransfers([{ id: 1, bankName: 'بنك الخرطوم (بنكك)', customBankName: '', bankRef: '', amount: '', sender: '', recipient: '' }])
            setPaidAmountInput('')
            setBalanceDeductInput('')
            setSplitCash('')
            setSplitBank('')
            setSplitCheque('')
            setSplitBalance('')
            setOfflineQueueCount(getOfflineSalesQueue().length)
        }

        // Check if offline before making request
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            handleOfflineSave()
            setLoading(false)
            return
        }

        try {
            const res = await fetch('/api/sales', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submitPayload)
            })

            if (res.ok) {
                const data = await res.json()
                setShowCheckoutModal(false)
                if (status === 'QUOTATION') {
                    alert('تم حفظ عرض السعر بنجاح')
                } else {
                    alert('تم حفظ الفاتورة بنجاح')
                }
                router.push(`/sales/${data.id}`)
                router.refresh()
            } else {
                const errorData = await res.json()
                if (res.status === 409 && errorData.duplicateDetails) {
                    setServerDuplicateError(errorData)
                    setShowCheckoutModal(true)
                }
                alert(`${errorData.error || 'حدث خطأ أثناء الحفظ'}\n${errorData.details || ''}`)
                console.error('Save error details:', errorData)
            }
        } catch (error) {
            console.warn('Network error during sale creation, switching to offline local save:', error)
            // Automatic graceful fallback to offline queue!
            handleOfflineSave()
        } finally {
            setLoading(false)
        }
    }

    return (
        <>
            <main className="min-h-screen lg:h-screen bg-slate-100 flex flex-col print:hidden lg:overflow-hidden select-none">
                <Navbar />

                <div className="flex-1 flex flex-col p-2 sm:p-3 lg:overflow-hidden max-w-[1720px] mx-auto w-full gap-2 min-h-0">
                    {/* Top Bar: Controls, Customer Selector & Date */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-xs px-3 py-2 flex flex-wrap justify-between items-center gap-2 shrink-0">
                        <div className="flex items-center gap-2">
                            <Link href="/sales" className="text-slate-600 hover:text-blue-600 hover:bg-slate-100 p-1.5 rounded-lg transition-colors" title="رجوع للمبيعات">
                                <ArrowLeft size={20} />
                            </Link>
                            <h1 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-1.5">
                                <span>نقطة البيع السريعة (POS)</span>
                            </h1>

                            {/* Network & Offline Status Indicator */}
                            <div className="flex items-center gap-1.5 mr-2">
                                {isOnline ? (
                                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                                        <Wifi size={12} className="text-emerald-600" />
                                        <span>متصل</span>
                                    </span>
                                ) : (
                                    <span className="text-[11px] font-black text-amber-950 bg-amber-400 border border-amber-500 px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-xs animate-pulse">
                                        <WifiOff size={12} />
                                        <span>أوفلاين (حفظ محلي)</span>
                                    </span>
                                )}
                                {offlineQueueCount > 0 && (
                                    <span className="text-[10px] font-bold text-blue-800 bg-blue-100 border border-blue-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <UploadCloud size={11} className="text-blue-600" />
                                        <span>{offlineQueueCount} معلقة</span>
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Customer Search & Date */}
                        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                            {/* Autocomplete Customer Input */}
                            <div className="relative min-w-[240px] max-w-sm flex-1" ref={customerDropdownRef}>
                                <div className="relative flex items-center">
                                    <input
                                        type="text"
                                        placeholder="اسم العميل أو رقمه أو مسجل..."
                                        value={customer}
                                        onFocus={() => setCustomerMenuOpen(true)}
                                        onChange={(e) => {
                                            setCustomer(e.target.value)
                                            setCustomerMenuOpen(true)
                                            if (selectedCustomerId) {
                                                const found = registeredCustomers.find(c => c.id === parseInt(selectedCustomerId))
                                                if (found && found.name !== e.target.value) {
                                                    setSelectedCustomerId('')
                                                }
                                            }
                                        }}
                                        className={`w-full h-9 text-xs font-bold pl-8 pr-3 rounded-lg border transition-all outline-none ${
                                            selectedCustomerId
                                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-black'
                                                : 'bg-slate-50 border-slate-300 text-slate-800 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-400'
                                        }`}
                                    />
                                    {customer ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCustomer('')
                                                setSelectedCustomerId('')
                                            }}
                                            className="absolute left-2 text-slate-400 hover:text-red-500 p-0.5"
                                            title="مسح"
                                        >
                                            <X size={14} />
                                        </button>
                                    ) : (
                                        <User size={14} className="absolute left-2.5 text-slate-400 pointer-events-none" />
                                    )}
                                </div>

                                {/* Customer Autocomplete Dropdown */}
                                {customerMenuOpen && (
                                    <div className="absolute top-full mt-1 right-0 left-0 bg-white border border-slate-300 rounded-xl shadow-2xl z-50 max-h-64 overflow-y-auto divide-y divide-slate-100">
                                        <div className="p-1.5 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500 font-bold border-b">
                                            <span>العملاء المسجلون ({registeredCustomers.length})</span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setCustomer('عميل نقدي')
                                                    setSelectedCustomerId('')
                                                    setCustomerMenuOpen(false)
                                                }}
                                                className="text-blue-600 hover:underline text-[10px]"
                                            >
                                                عميل نقدي فوري
                                            </button>
                                        </div>
                                        {filteredCustomers.length === 0 ? (
                                            <div className="p-3 text-center text-xs text-slate-400">
                                                لا يوجد عميل بهذا الاسم — سيتم حفظ الاسم كعميل يدوي
                                            </div>
                                        ) : (
                                            filteredCustomers.map(c => (
                                                <button
                                                    key={c.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setCustomer(c.name)
                                                        setSelectedCustomerId(c.id.toString())
                                                        setCustomerMenuOpen(false)
                                                    }}
                                                    className={`w-full text-right p-2 text-xs hover:bg-blue-50 transition-colors flex items-center justify-between ${
                                                        selectedCustomerId === c.id.toString() ? 'bg-emerald-50 font-black text-emerald-900' : 'text-slate-800'
                                                    }`}
                                                >
                                                    <div>
                                                        <div className="font-bold flex items-center gap-1.5">
                                                            <span>{c.name}</span>
                                                            {c.company && <span className="text-[10px] text-slate-500">({c.company})</span>}
                                                        </div>
                                                        {c.phone && <div className="text-[10px] text-slate-400 font-mono">{c.phone}</div>}
                                                    </div>
                                                    {c.remainingBalance > 0 ? (
                                                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                                                            له: {c.remainingBalance.toLocaleString()} ج.س
                                                        </span>
                                                    ) : c.remainingBalance < 0 ? (
                                                        <span className="text-[10px] font-bold text-red-700 bg-red-100 px-1.5 py-0.5 rounded">
                                                            عليه: {Math.abs(c.remainingBalance).toLocaleString()} ج.س
                                                        </span>
                                                    ) : null}
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Date Picker */}
                            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2 h-9">
                                <Calendar size={14} className="text-slate-500 shrink-0" />
                                <input
                                    type="date"
                                    value={createdAt}
                                    onChange={(e) => setCreatedAt(e.target.value)}
                                    className="bg-transparent text-xs font-bold text-slate-800 outline-none w-28 font-mono"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Main Layout Grid */}
                    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0 lg:overflow-hidden">
                        {/* LEFT COLUMN: Products Catalog & Search (lg:col-span-6) */}
                        <div className="lg:col-span-6 flex flex-col gap-2 min-h-[420px] lg:min-h-0 h-full">
                            {/* Search Bar & Fast Filters */}
                            <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-2 shrink-0">
                                <div className="flex items-center gap-2">
                                    <div className="relative flex-1">
                                        <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="ابحث بالاسم، المقاس (مثال: 40*40 أو 80*40)، السماكة (1.5)، أو التصنيف..."
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            className="w-full h-9 pr-9 pl-8 text-xs font-bold bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 focus:border-blue-500 rounded-lg outline-none transition-all"
                                        />
                                        {searchTerm && (
                                            <button
                                                onClick={() => setSearchTerm('')}
                                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                            >
                                                <X size={14} />
                                            </button>
                                        )}
                                    </div>

                                    {/* Profit Margins Toggle */}
                                    <button
                                        type="button"
                                        onClick={() => setShowMargins(!showMargins)}
                                        className={`h-9 px-2.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-all shrink-0 ${
                                            showMargins
                                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                                                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                        }`}
                                        title={showMargins ? 'إخفاء تفاصيل وهوامش الربح لجعل الجدول مضغوطاً' : 'عرض هوامش وأرباح القطع بناءً على التكلفة وسعر الصرف'}
                                    >
                                        {showMargins ? <EyeOff size={14} /> : <Eye size={14} />}
                                        <span className="hidden sm:inline">الهوامش</span>
                                    </button>
                                </div>

                                {/* Categories Pills */}
                                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                                    <button
                                        type="button"
                                        onClick={() => setActiveCategory('')}
                                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shrink-0 border ${
                                            activeCategory === ''
                                                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        الكل ({products.length})
                                    </button>
                                    {categories.map(cat => (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() => setActiveCategory(cat.name)}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shrink-0 border ${
                                                activeCategory === cat.name
                                                    ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {cat.name}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Products Table (Scrollable Container) */}
                            <div className="flex-1 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col min-h-0">
                                <div className="flex-1 overflow-y-auto w-full">
                                    {filteredProducts.length === 0 ? (
                                        <div className="h-full flex flex-col items-center justify-center text-slate-400 p-8">
                                            <Search size={40} className="mb-2 text-slate-300" />
                                            <p className="text-sm font-bold">لا توجد منتجات مطابقة للبحث</p>
                                        </div>
                                    ) : (
                                        <table className="w-full text-right text-xs">
                                            <thead className="bg-slate-100 text-slate-700 font-black sticky top-0 z-10 border-b border-slate-200 shadow-2xs">
                                                <tr>
                                                    <th className="p-2">المنتج والمواصفات</th>
                                                    <th className="p-2 w-20 text-center">السماكة</th>
                                                    <th className="p-2 w-16 text-center">المتوفر</th>
                                                    <th className="p-2 w-28 text-left">السعر</th>
                                                    <th className="p-2 w-12 text-center">إضافة</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {filteredProducts.map(product => {
                                                    const itemWeight = product.weightPerUnit || 0
                                                    const itemPPU = product.purchasePriceUSD || 0
                                                    const itemTransport = product.transportCostUSD || 15
                                                    const sellingPricePerTonUSD = product.category?.sellingPricePerTonUSD || 0

                                                    const unitCostSDG = (itemPPU + ((itemWeight / 1000) * itemTransport)) * exchangeRate
                                                    const netProfit = product.price - unitCostSDG
                                                    const finalProfit = product.price - (unitCostSDG * 1.15)
                                                    const priceByWeight = (itemWeight / 1000) * sellingPricePerTonUSD * exchangeRate
                                                    const inCartItem = cart.find(c => c.productId === product.id)

                                                    return (
                                                        <tr
                                                            key={product.id}
                                                            onClick={() => addToCart(product)}
                                                            className={`cursor-pointer transition-colors ${
                                                                inCartItem ? 'bg-blue-50/50 hover:bg-blue-100/60' : 'hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            <td className="p-2">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="font-black text-slate-900">{product.name}</span>
                                                                    {product.type && (
                                                                        <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                                                            {product.type}
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                {/* Optional Profit Margins & Cost Breakdown */}
                                                                {showMargins && exchangeRate > 0 && (itemPPU > 0 || (sellingPricePerTonUSD > 0 && itemWeight > 0)) && (
                                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]" onClick={e => e.stopPropagation()}>
                                                                        {itemPPU > 0 && (
                                                                            <>
                                                                                <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold border border-emerald-200 whitespace-nowrap">
                                                                                    صافي الربح: {Math.round(netProfit).toLocaleString()} ج.س
                                                                                </span>
                                                                                <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-bold border border-blue-200 whitespace-nowrap">
                                                                                    النهائي (-15%): {Math.round(finalProfit).toLocaleString()} ج.س
                                                                                </span>
                                                                            </>
                                                                        )}
                                                                        {sellingPricePerTonUSD > 0 && itemWeight > 0 && (
                                                                            <span className="bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded font-bold border border-purple-200 whitespace-nowrap">
                                                                                بالوزن: {Math.round(priceByWeight).toLocaleString()} ج.س
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            <td className="p-2 text-center">
                                                                {product.thickness ? (
                                                                    <span className="text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 font-bold font-mono">
                                                                        {product.thickness} مم
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-slate-300">-</span>
                                                                )}
                                                            </td>

                                                             <td className="p-2 text-center">
                                                                <span className={`px-1.5 py-0.5 rounded text-[11px] font-black font-mono inline-block ${
                                                                    product.quantity > 0
                                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                        : 'bg-red-50 text-red-600 border border-red-200'
                                                                }`}>
                                                                    {product.quantity}
                                                                </span>
                                                                {/* Other Branches Live Stock Visibility */}
                                                                {allBranchProducts.length > 0 && (
                                                                    <div className="flex flex-wrap justify-center gap-0.5 mt-1">
                                                                        {getProductBranchStocks(product)
                                                                            .filter(bs => bs.branchId !== activeBranchId)
                                                                            .map(bs => (
                                                                                <span
                                                                                    key={bs.branchId}
                                                                                    title={`المتوفر في ${bs.branchName}: ${bs.quantity} قطعة`}
                                                                                    className={`text-[9px] px-1 py-0.2 rounded font-bold whitespace-nowrap ${
                                                                                        bs.quantity > 0
                                                                                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                                                                            : 'bg-slate-100 text-slate-400'
                                                                                    }`}
                                                                                >
                                                                                    {bs.shortName}: {bs.quantity}
                                                                                </span>
                                                                            ))}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            <td className="p-2 text-left">
                                                                <div className="font-black font-mono text-slate-900 leading-tight">
                                                                    {product.price.toLocaleString()} <span className="text-[10px] text-slate-500 font-sans">ج.س</span>
                                                                </div>
                                                                {exchangeRate > 0 && product.price > 0 && (
                                                                    <div className="text-[10px] font-bold text-emerald-600 font-mono">
                                                                        ${(product.price / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            <td className="p-1 text-center" onClick={e => e.stopPropagation()}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => addToCart(product)}
                                                                    className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white border border-blue-200 transition-all flex items-center justify-center mx-auto shadow-2xs active:scale-95"
                                                                    title="إضافة للسلة"
                                                                >
                                                                    <Plus size={16} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    )
                                                })}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* RIGHT COLUMN: Dedicated Full-Height Shopping Cart Table (lg:col-span-6) */}
                        <div className="lg:col-span-6 flex flex-col h-full bg-white border-2 border-blue-200 rounded-xl shadow-md overflow-hidden min-h-[460px] lg:min-h-0">
                            {/* 1. Slim Cart Header */}
                            <div className="bg-blue-50/90 px-3 py-2 border-b border-blue-100 shrink-0 space-y-1.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5">
                                        <ShoppingCart size={18} className="text-blue-700" />
                                        <h2 className="font-black text-sm text-blue-950">سلة المشتريات</h2>
                                        <span className="bg-blue-600 text-white px-2 py-0.5 rounded-full text-[11px] font-mono font-bold">
                                            {cart.length} {cart.length === 1 ? 'صنف' : 'أصناف'}
                                        </span>
                                        {totalUnits > 0 && (
                                            <span className="bg-white border border-blue-200 text-blue-900 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold">
                                                {totalUnits} قطعة
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        {totalWeightKg > 0 && (
                                            <span className="bg-slate-800 text-white px-2 py-0.5 rounded-md text-[11px] font-mono font-bold flex items-center gap-1 shadow-2xs">
                                                <span>{totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن` : `${totalWeightKg.toLocaleString()} كجم`}</span>
                                            </span>
                                        )}
                                        {cart.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={clearCart}
                                                className="text-red-500 hover:text-red-700 text-xs font-bold hover:bg-red-50 px-1.5 py-1 rounded transition-colors flex items-center gap-1"
                                                title="تفريغ السلة"
                                            >
                                                <Trash2 size={14} />
                                                <span className="hidden sm:inline text-[11px]">تفريغ</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Compact Default Delivery Branch Selector */}
                                {branches.length > 0 && (
                                    <div className="flex items-center justify-between gap-2 bg-white px-2 py-1 rounded-lg border border-blue-200/80 shadow-2xs text-xs">
                                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                            <span className="text-slate-600 font-bold shrink-0 text-[11px]">الاستلام الافتراضي:</span>
                                            <select
                                                value={dispatchBranchId}
                                                onChange={(e) => {
                                                    const newId = e.target.value
                                                    setDispatchBranchId(newId)
                                                    if (cart.length > 0) {
                                                        setCart(prev => prev.map(it => ({ ...it, dispatchBranchId: parseInt(newId) })))
                                                    }
                                                }}
                                                className="w-full text-xs font-black bg-transparent outline-none text-blue-950 cursor-pointer truncate"
                                            >
                                                {branches.map(b => (
                                                    <option key={b.id} value={b.id}>
                                                        {b.id === activeBranchId ? `${b.name} (فرع السداد الحالي)` : `مخزن ${b.name} (استلام خارجي)`}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        {pickupBranchSummary.length > 1 && (
                                            <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shrink-0 whitespace-nowrap">
                                                {pickupBranchSummary.length} فروع استلام
                                            </span>
                                        )}
                                    </div>
                                )}

                                {/* Customer Deposit / Debt Alert */}
                                {selectedCustomer && selectedCustomer.remainingBalance !== 0 && (
                                    <div>
                                        {selectedCustomer.remainingBalance > 0 ? (
                                            <div className="bg-emerald-50 border border-emerald-300 px-2 py-1 rounded-lg flex items-center justify-between text-xs text-emerald-950">
                                                <div className="flex items-center gap-1.5">
                                                    <span></span>
                                                    <span className="font-bold">رصيد مودع: <strong className="font-mono text-emerald-700">{selectedCustomer.remainingBalance.toLocaleString()}</strong> ج.س</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const deduct = Math.min(finalTotal, Math.max(0, selectedCustomer.remainingBalance))
                                                        setPaymentMethod('CUSTOMER_BALANCE')
                                                        setBalanceDeductInput(deduct.toString())
                                                        if (cart.length > 0) setShowCheckoutModal(true)
                                                    }}
                                                    className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold shadow-2xs"
                                                >
                                                    خصم من الرصيد
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="bg-amber-50 border border-amber-300 px-2 py-1 rounded-lg flex items-center gap-1.5 text-xs text-amber-950">
                                                <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                                                <span className="font-bold">تنبيه مديونية: العميل مدين بمبلغ: <strong className="font-mono text-red-600">{Math.abs(selectedCustomer.remainingBalance).toLocaleString()}</strong> ج.س</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* 2. Compact Tabular Cart Items (Full Vertical Space ~80%+) */}
                            <div className="flex-1 overflow-y-auto min-h-0 bg-white">
                                {cart.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                                        <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-3">
                                            <ShoppingCart size={28} className="text-slate-300" />
                                        </div>
                                        <p className="text-sm font-black text-slate-500">سلة المشتريات فارغة</p>
                                        <p className="text-xs text-slate-400 mt-1">اضغط على أي صنف من القائمة لإضافته مباشرة وستظهر كل الأصناف والأسعار هنا بوضوح</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-right border-collapse">
                                        <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs text-[11px] font-black text-slate-600 border-b border-slate-200">
                                            <tr>
                                                <th className="py-2 px-1.5 text-center w-7">#</th>
                                                <th className="py-2 px-2">الصنف وفرع الاستلام</th>
                                                <th className="py-2 px-1.5 text-center w-[138px]">الكمية</th>
                                                <th className="py-2 px-1.5 text-center w-[88px]">سعر الوحدة</th>
                                                <th className="py-2 px-2 text-left w-[96px]">الإجمالي</th>
                                                <th className="py-2 px-1 w-7"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 text-xs">
                                            {cart.map((item, idx) => {
                                                const discountVal = parseFloat(discount) || 0
                                                const safeSubtotal = subtotal > 0 ? subtotal : 1
                                                const discountRatio = subtotal > 0 && discountVal > 0 ? discountVal / safeSubtotal : 0
                                                const itemQty = item.quantity || 0
                                                const itemOriginalTotal = Math.round((item.price || 0) * itemQty)
                                                const itemDiscount = Math.round(itemOriginalTotal * discountRatio)
                                                const itemDiscountedTotal = itemOriginalTotal - itemDiscount
                                                const origProd = products.find(p => p.id === item.productId)
                                                const itemBranchId = item.dispatchBranchId || parseInt(dispatchBranchId) || activeBranchId
                                                const branchStocks = getProductBranchStocks({ sku: item.sku, name: item.name })
                                                const selectedBranchStock =
                                                    branchStocks.find(bs => bs.branchId === itemBranchId)?.quantity ??
                                                    (itemBranchId === activeBranchId ? origProd?.quantity ?? 0 : 0)
                                                const isOverStock = item.quantity > selectedBranchStock
                                                const isExternalPickup = itemBranchId !== activeBranchId

                                                return (
                                                    <tr
                                                        key={item.productId}
                                                        className={`transition-colors group ${
                                                            isExternalPickup
                                                                ? 'bg-amber-50/55 hover:bg-amber-50'
                                                                : idx % 2 === 1
                                                                ? 'bg-slate-50/40 hover:bg-blue-50/40'
                                                                : 'bg-white hover:bg-blue-50/40'
                                                        }`}
                                                    >
                                                        {/* Row # */}
                                                        <td className="py-1.5 px-1.5 text-center font-mono text-[11px] font-bold text-slate-400 align-middle">
                                                            {idx + 1}
                                                        </td>

                                                        {/* Product Name + Inline Pickup Branch */}
                                                        <td className="py-1.5 px-2 align-middle">
                                                            <div className="font-black text-xs text-slate-900 leading-snug flex items-center gap-1 flex-wrap">
                                                                <span>{item.name}</span>
                                                                {item.thickness && (
                                                                    <span className="text-[10px] text-blue-700 bg-blue-50 border border-blue-100 px-1 rounded font-mono">
                                                                        {item.thickness}مم
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                                                                {branches.length > 0 && (
                                                                    <select
                                                                        value={itemBranchId}
                                                                        onChange={(e) => updateItemDispatchBranch(item.productId, parseInt(e.target.value))}
                                                                        title="فرع استلام هذا الصنف"
                                                                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border outline-none cursor-pointer max-w-[190px] ${
                                                                            isExternalPickup
                                                                                ? 'bg-amber-100 text-amber-950 border-amber-400'
                                                                                : 'bg-slate-100/90 text-slate-700 border-slate-200 hover:border-slate-300'
                                                                        }`}
                                                                    >
                                                                        {branches.map(b => {
                                                                            const st = branchStocks.find(bs => bs.branchId === b.id)?.quantity
                                                                            return (
                                                                                <option key={b.id} value={b.id}>
                                                                                    {b.id !== activeBranchId ? '' : ''}{b.name} {st !== undefined ? `(${st})` : ''}
                                                                                </option>
                                                                            )
                                                                        })}
                                                                    </select>
                                                                )}
                                                                {isOverStock && (
                                                                    <span className="text-[10px] font-black text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.2 rounded whitespace-nowrap">
                                                                        متوفر {selectedBranchStock}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Compact Qty Stepper + Quick +5 */}
                                                        <td className="py-1.5 px-1.5 align-middle">
                                                            <div className="flex items-center justify-center gap-1">
                                                                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white shadow-2xs">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => updateQuantity(item.productId, Math.max(1, item.quantity - 1))}
                                                                        className="px-1.5 py-1 hover:bg-slate-100 text-slate-600 transition-colors"
                                                                        title="إنقاص 1"
                                                                    >
                                                                        <Minus size={11} />
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        value={item.quantity === 0 ? '' : item.quantity}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value
                                                                            if (val === '') updateQuantity(item.productId, 0)
                                                                            else updateQuantity(item.productId, parseInt(val) || 1)
                                                                        }}
                                                                        onBlur={(e) => {
                                                                            if (!e.target.value || parseInt(e.target.value) < 1) updateQuantity(item.productId, 1)
                                                                        }}
                                                                        className="w-10 text-center text-xs font-black border-x border-slate-200 py-0.5 outline-none font-mono bg-white"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                                                                        className="px-1.5 py-1 hover:bg-slate-100 text-blue-600 font-bold transition-colors"
                                                                        title="زيادة 1"
                                                                    >
                                                                        <Plus size={11} />
                                                                    </button>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateQuantity(item.productId, item.quantity + 5)}
                                                                    className="px-1.5 py-1 text-[10px] font-black bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 rounded border border-slate-200 transition-colors"
                                                                    title="زيادة 5 قطع"
                                                                >
                                                                    +5
                                                                </button>
                                                            </div>
                                                        </td>

                                                        {/* Editable Unit Price */}
                                                        <td className="py-1.5 px-1.5 align-middle text-center">
                                                            {(() => {
                                                                const bcWarn = belowCostMap.get(item.productId)
                                                                return (
                                                                    <div className="flex flex-col items-center gap-0.5">
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            value={item.price}
                                                                            onChange={(e) => updatePrice(item.productId, parseFloat(e.target.value) || 0)}
                                                                            title={
                                                                                bcWarn
                                                                                    ? `تحذير: السعر الصافي (${bcWarn.netUnitPrice.toLocaleString()}) أقل من التكلفة الحقيقية (${bcWarn.landedUnitCostSDG.toLocaleString()} ج.س)`
                                                                                    : 'تعديل سعر الوحدة'
                                                                            }
                                                                            className={`w-[78px] h-7 text-center text-xs font-black font-mono rounded-md outline-none px-1 border ${
                                                                                bcWarn
                                                                                    ? 'text-rose-700 bg-rose-50 border-rose-400 focus:border-rose-600'
                                                                                    : 'text-blue-800 bg-slate-50 hover:bg-white focus:bg-white border-slate-200 focus:border-blue-500'
                                                                            }`}
                                                                        />
                                                                        {bcWarn && (
                                                                            <span
                                                                                title={`التكلفة الحقيقية: ${bcWarn.landedUnitCostSDG.toLocaleString()} ج.س`}
                                                                                className="text-[9px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1 rounded whitespace-nowrap"
                                                                            >
                                                                                أقل من التكلفة ({bcWarn.landedUnitCostSDG.toLocaleString()})
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                )
                                                            })()}
                                                        </td>

                                                        {/* Line Total */}
                                                        <td className="py-1.5 px-2 align-middle text-left">
                                                            {discountRatio > 0 && (
                                                                <span className="text-[10px] text-slate-400 line-through block leading-none font-mono">
                                                                    {itemOriginalTotal.toLocaleString()}
                                                                </span>
                                                            )}
                                                            <div className="font-black text-xs text-slate-900 font-mono whitespace-nowrap">
                                                                {itemDiscountedTotal.toLocaleString()} <span className="text-[9px] font-sans text-slate-400">ج.س</span>
                                                            </div>
                                                        </td>

                                                        {/* Delete Row */}
                                                        <td className="py-1.5 px-1 align-middle text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeFromCart(item.productId)}
                                                                className="text-slate-300 hover:text-red-500 p-1 rounded hover:bg-red-50 transition-colors"
                                                                title="حذف من السلة"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>

                            {/* 3. Slim Compact Cart Footer Bar (Leaves ~85% of height for Cart Items!) */}
                            <div className="shrink-0 bg-white border-t-2 border-slate-200 p-2.5 flex flex-col gap-2 shadow-[0_-6px_18px_rgba(0,0,0,0.06)]">
                                {/* Compact Total Strip */}
                                <div className="flex justify-between items-center bg-slate-900 text-white px-3 py-2 rounded-xl shadow-xs border-b-2 border-blue-500 gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-bold text-slate-400">الإجمالي الصافي:</span>
                                            {paymentMethod !== 'CASH' && (
                                                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded ${
                                                    hasBlockingDuplicateReceipt
                                                        ? 'bg-rose-600 text-white'
                                                        : 'bg-blue-500/25 text-blue-200 border border-blue-400/30'
                                                }`}>
                                                    {hasBlockingDuplicateReceipt
                                                        ? 'إشعار مكرر'
                                                        : paymentMethod === 'CUSTOMER_BALANCE'
                                                        ? 'خصم من الرصيد'
                                                        : paymentMethod === 'BANK'
                                                        ? 'بنكك'
                                                        : paymentMethod === 'CREDIT'
                                                        ? 'آجل'
                                                        : paymentMethod === 'CHEQUE'
                                                        ? 'شيك'
                                                        : 'مجزأ'}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-baseline gap-1.5">
                                            <span className="font-black text-2xl font-mono leading-tight">{finalTotal.toLocaleString()}</span>
                                            <span className="text-xs text-slate-400 font-sans">ج.س</span>
                                            {exchangeRate > 0 && finalTotal > 0 && currency === 'SDG' && (
                                                <span className="text-xs text-emerald-400 font-bold font-mono mr-1">
                                                    (${((finalTotal / exchangeRate)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-left text-xs shrink-0">
                                        {parseFloat(discount) > 0 ? (
                                            <>
                                                <span className="text-slate-400 line-through block font-mono text-[11px]">{subtotal.toLocaleString()}</span>
                                                <span className="text-emerald-400 font-bold bg-emerald-950/80 px-1.5 py-0.5 rounded text-[10px]">
                                                    خصم: -{parseFloat(discount).toLocaleString()}
                                                </span>
                                            </>
                                        ) : (
                                            <div className="text-[11px] text-slate-300 font-bold font-mono">
                                                {cart.length} {cart.length === 1 ? 'صنف' : 'أصناف'} • {totalUnits} قطعة
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Below-Cost Guard Warning Strip */}
                                {belowCostList.length > 0 && (
                                    <div
                                        className={`rounded-lg px-2.5 py-2 border text-[11px] flex flex-col gap-1 ${
                                            canSellBelowCost
                                                ? 'bg-amber-50 border-amber-300 text-amber-950'
                                                : 'bg-rose-50 border-rose-300 text-rose-900'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold flex items-center gap-1.5">
                                                <AlertTriangle size={14} className={canSellBelowCost ? 'text-amber-600 shrink-0' : 'text-rose-600 shrink-0'} />
                                                {canSellBelowCost
                                                    ? `تحذير تكلفة: ${belowCostList.length} صنف بأقل من التكلفة الحقيقية (خسارة ${totalBelowCostLoss.toLocaleString()} ج.س)`
                                                    : `محظور: ${belowCostList.length} صنف بسعر أقل من التكلفة — لا تملك صلاحية البيع بالخسارة`}
                                            </span>
                                        </div>
                                        {canSellBelowCost && (
                                            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-amber-900">
                                                <input
                                                    type="checkbox"
                                                    checked={confirmBelowCost}
                                                    onChange={e => setConfirmBelowCost(e.target.checked)}
                                                    className="w-3.5 h-3.5 rounded accent-amber-600"
                                                />
                                                <span>أوافق كمدير على البيع بأقل من التكلفة وتوثيقه في سجل الرقابة</span>
                                            </label>
                                        )}
                                    </div>
                                )}

                                {/* Fast Action Bar: Open Checkout Modal + 1-Click Quick Cash + Quotation */}
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        onClick={() => setShowCheckoutModal(true)}
                                        disabled={cart.length === 0}
                                        className="flex-1 h-11 text-sm font-black bg-gradient-to-l from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md transition-all active:scale-98 flex items-center justify-center gap-2"
                                    >
                                        <CreditCard size={17} />
                                        <span>إتمام الدفع والاعتماد</span>
                                        <kbd className="hidden sm:inline-block text-[10px] font-mono bg-white/20 border border-white/30 px-1.5 py-0.5 rounded">
                                            F9
                                        </kbd>
                                    </Button>

                                    <Button
                                        type="button"
                                        onClick={() => handleSubmit('PAID', 'CASH')}
                                        disabled={loading || cart.length === 0 || (belowCostList.length > 0 && !canSellBelowCost)}
                                        className="h-11 px-3 sm:px-3.5 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shrink-0 flex items-center gap-1 active:scale-98"
                                        title="اعتماد سداد نقدي كاش فوري لكامل المبلغ بضغطة واحدة"
                                    >
                                        <Zap size={15} />
                                        <span>{loading ? '...' : 'كاش سريع'}</span>
                                    </Button>

                                    <Button
                                        type="button"
                                        onClick={() => handleSubmit('QUOTATION')}
                                        disabled={loading || cart.length === 0}
                                        variant="outline"
                                        className="h-11 px-2.5 sm:px-3 text-xs font-bold border-slate-300 text-slate-700 hover:bg-slate-100 shrink-0 flex items-center gap-1 shadow-2xs"
                                        title="حفظ كعرض سعر مسودة دون خصم من المخزون"
                                    >
                                        <FileText size={15} />
                                        <span className="hidden sm:inline">عرض سعر</span>
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            {/* Dedicated Spacious Checkout & Payment Modal */}
            {showCheckoutModal && (
                <div
                    className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 print:hidden animate-fade-in"
                    onClick={() => { if (!loading) setShowCheckoutModal(false) }}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] overflow-hidden flex flex-col border border-slate-200 animate-slide-up"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3 flex items-center justify-between gap-3 shrink-0 border-b-2 border-blue-500">
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center shrink-0">
                                    <CreditCard size={19} className="text-blue-300" />
                                </div>
                                <div>
                                    <h3 className="text-sm sm:text-base font-black leading-tight">إتمام الدفع واعتماد الفاتورة</h3>
                                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-300 font-bold mt-0.5">
                                        <span className="flex items-center gap-1">
                                            <User size={11} className="text-blue-300" />
                                            {customer || 'عميل نقدي'}
                                        </span>
                                        <span>•</span>
                                        <span className="font-mono">{createdAt}</span>
                                        <span>•</span>
                                        <span className="font-mono">{cart.length} {cart.length === 1 ? 'صنف' : 'أصناف'} ({totalUnits} قطعة)</span>
                                        {totalWeightKg > 0 && (
                                            <>
                                                <span>•</span>
                                                <span className="font-mono">{totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن` : `${totalWeightKg.toLocaleString()} كجم`}</span>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowCheckoutModal(false)}
                                disabled={loading}
                                className="text-slate-300 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors flex items-center gap-1 text-xs font-bold"
                                title="إغلاق والعودة للسلة (Esc)"
                            >
                                <span className="hidden sm:inline text-[11px] font-mono text-slate-400">Esc</span>
                                <X size={18} />
                            </button>
                        </div>

                        {/* Modal Split Body: Cart Review (Right) + Payment Controls (Left) */}
                        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-y-auto lg:overflow-hidden">
                            {/* RIGHT PANE: Full Cart Items & Prices Review (lg:col-span-5) */}
                            <div className="lg:col-span-5 bg-slate-50 border-b lg:border-b-0 lg:border-l border-slate-200 flex flex-col min-h-0 lg:max-h-full">
                                <div className="px-4 py-2.5 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between shrink-0">
                                    <div className="flex items-center gap-1.5 font-black text-xs text-slate-800">
                                        <ShoppingCart size={15} className="text-blue-700" />
                                        <span>مراجعة الأصناف المشتراة والأسعار</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowCheckoutModal(false)}
                                        className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline"
                                    >
                                        تعديل السلة ←
                                    </button>
                                </div>

                                <div className="flex-1 overflow-y-auto min-h-0 max-h-56 lg:max-h-none">
                                    <table className="w-full text-right border-collapse text-xs">
                                        <thead className="sticky top-0 bg-white/95 text-[10px] font-black text-slate-500 border-b border-slate-200">
                                            <tr>
                                                <th className="py-1.5 px-2 text-center w-6">#</th>
                                                <th className="py-1.5 px-2">الصنف وفرع الاستلام</th>
                                                <th className="py-1.5 px-2 text-center">الكمية × السعر</th>
                                                <th className="py-1.5 px-2 text-left">الإجمالي</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200/70">
                                            {cart.map((item, idx) => {
                                                const itemBranchId = item.dispatchBranchId || parseInt(dispatchBranchId) || activeBranchId
                                                const branchObj = branches.find(b => b.id === itemBranchId)
                                                const isExt = itemBranchId !== activeBranchId
                                                const lineTotal = Math.round((item.price || 0) * (item.quantity || 0))
                                                return (
                                                    <tr key={item.productId} className={isExt ? 'bg-amber-50/70' : 'bg-white/70'}>
                                                        <td className="py-1.5 px-2 text-center font-mono text-[10px] text-slate-400">{idx + 1}</td>
                                                        <td className="py-1.5 px-2">
                                                            <div className="font-black text-slate-900 text-[11px] leading-snug">{item.name}</div>
                                                            {branchObj && (
                                                                <span className={`inline-block mt-0.5 text-[9px] font-black px-1.5 py-0.2 rounded ${
                                                                    isExt
                                                                        ? 'bg-amber-200/80 text-amber-950'
                                                                        : 'bg-slate-200/70 text-slate-600'
                                                                }`}>
                                                                    {isExt ? `استلام: ${branchObj.name}` : `${branchObj.name}`}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-center font-mono text-[11px] font-bold text-slate-700 whitespace-nowrap">
                                                            {item.quantity} × {item.price.toLocaleString()}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-black text-slate-900 whitespace-nowrap">
                                                            {lineTotal.toLocaleString()}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Multi-branch Pickup Notice + Totals Breakdown */}
                                <div className="shrink-0 bg-white border-t border-slate-200 p-3 space-y-2">
                                    {pickupBranchSummary.some(b => b.isExternal) && (
                                        <div className="bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-amber-950 flex flex-wrap items-center gap-1.5">
                                            <span className="font-black">توزيع الاستلام:</span>
                                            {pickupBranchSummary.map(bs => (
                                                <span
                                                    key={bs.branchId}
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                        bs.isExternal ? 'bg-amber-200 text-amber-950' : 'bg-white border border-amber-200 text-slate-800'
                                                    }`}
                                                >
                                                    {bs.branchName} ({bs.itemCount})
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    <div className="space-y-1 text-xs">
                                        {(() => {
                                            const cartKg = cart.reduce((sum, it) => {
                                                const prodObj = products.find(p => p.id === it.productId)
                                                return sum + getUnitWeightKg(prodObj as any) * (it.quantity || 0)
                                            }, 0)
                                            const cartTons = cartKg / 1000
                                            return cartTons > 0 ? (
                                                <div className="flex justify-between text-amber-800 font-black bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                                                    <span>إجمالي الوزن:</span>
                                                    <span className="font-mono">{cartTons.toFixed(3)} طن ({Math.round(cartKg).toLocaleString()} كجم)</span>
                                                </div>
                                            ) : null
                                        })()}
                                        <div className="flex justify-between text-slate-600 font-bold">
                                            <span>المجموع الفرعي:</span>
                                            <span className="font-mono">{subtotal.toLocaleString()} ج.س</span>
                                        </div>
                                        {parseFloat(discount) > 0 && (
                                            <div className="flex justify-between text-emerald-700 font-bold">
                                                <span>الخصم الإضافي:</span>
                                                <span className="font-mono">-{parseFloat(discount).toLocaleString()} ج.س</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-200">
                                            <span className="font-black text-slate-900 text-sm">الإجمالي المستحق:</span>
                                            <div className="text-left">
                                                <span className="font-black text-xl font-mono text-blue-900">{finalTotal.toLocaleString()}</span>
                                                <span className="text-xs font-bold text-slate-500 mr-1">ج.س</span>
                                                {exchangeRate > 0 && finalTotal > 0 && currency === 'SDG' && (
                                                    <div className="text-[11px] font-bold font-mono text-emerald-700">
                                                        ≈ ${((finalTotal / exchangeRate)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* LEFT PANE: Spacious Payment Method & Settlement Controls (lg:col-span-7) */}
                            <div className="lg:col-span-7 p-4 sm:p-5 overflow-y-auto space-y-4">
                                {/* Customer Deposit / Debt Alert inside Checkout */}
                                {selectedCustomer && selectedCustomer.remainingBalance !== 0 && (
                                    <div>
                                        {selectedCustomer.remainingBalance > 0 ? (
                                            <div className="bg-emerald-50 border border-emerald-300 px-3 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-base"></span>
                                                    <span className="font-bold">
                                                        رصيد العميل المودع:{' '}
                                                        <strong className="font-mono text-emerald-700 text-sm">
                                                            {selectedCustomer.remainingBalance.toLocaleString()}
                                                        </strong>{' '}
                                                        ج.س
                                                    </span>
                                                    {selectedCustomer.depositsByCurrency?.USD > 0 && (
                                                        <span className="text-[10px] font-mono font-black bg-white border border-emerald-300 text-emerald-800 px-1.5 py-0.5 rounded">
                                                            (يشمل ${Number(selectedCustomer.depositsByCurrency.USD).toLocaleString()} USD)
                                                        </span>
                                                    )}
                                                    {selectedCustomer.depositsByCurrency?.AED > 0 && (
                                                        <span className="text-[10px] font-mono font-black bg-white border border-teal-300 text-teal-800 px-1.5 py-0.5 rounded">
                                                            (يشمل {Number(selectedCustomer.depositsByCurrency.AED).toLocaleString()} د.إ)
                                                        </span>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const deduct = Math.min(finalTotal, Math.max(0, selectedCustomer.remainingBalance))
                                                        setPaymentMethod('CUSTOMER_BALANCE')
                                                        setBalanceDeductInput(deduct.toString())
                                                    }}
                                                    className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[11px] font-black shadow-2xs"
                                                >
                                                    خصم من رصيد العميل
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="bg-amber-50 border border-amber-300 px-3 py-2 rounded-xl flex items-center gap-2 text-xs text-amber-950">
                                                <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                                                <span className="font-bold">تنبيه مديونية سابقة على العميل: <strong className="font-mono text-red-600 text-sm">{Math.abs(selectedCustomer.remainingBalance).toLocaleString()}</strong> ج.س</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* 1. Payment Method Selector */}
                                <div>
                                    <label className="text-xs font-black text-slate-700 block mb-1.5">طريقة الدفع:</label>
                                    <div className={`grid ${availableCustomerBalance > 0 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-5'} gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200`}>
                                        <button
                                            type="button"
                                            onClick={() => setPaymentMethod('CASH')}
                                            className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                paymentMethod === 'CASH'
                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                    : 'text-slate-700 hover:bg-white'
                                            }`}
                                        >
                                            <Banknote size={16} />
                                            <span>كاش</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setPaymentMethod('BANK')}
                                            className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                paymentMethod === 'BANK'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-slate-700 hover:bg-white'
                                            }`}
                                        >
                                            <Building2 size={16} />
                                            <span>بنكك / تحويل</span>
                                        </button>

                                        {availableCustomerBalance > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setPaymentMethod('CUSTOMER_BALANCE')
                                                    const deduct = Math.min(finalTotal, availableCustomerBalance)
                                                    setBalanceDeductInput(deduct.toString())
                                                }}
                                                className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                    paymentMethod === 'CUSTOMER_BALANCE'
                                                        ? 'bg-teal-600 text-white shadow-sm'
                                                        : 'bg-teal-50/80 text-teal-800 border border-teal-200 hover:bg-teal-100'
                                                }`}
                                            >
                                                <Wallet size={16} />
                                                <span>خصم من الرصيد</span>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => setPaymentMethod('CREDIT')}
                                            className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                paymentMethod === 'CREDIT'
                                                    ? 'bg-amber-500 text-white shadow-sm'
                                                    : 'text-slate-700 hover:bg-white'
                                            }`}
                                        >
                                            <Calendar size={16} />
                                            <span>آجل</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setPaymentMethod('CHEQUE')}
                                            className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                paymentMethod === 'CHEQUE'
                                                    ? 'bg-purple-600 text-white shadow-sm'
                                                    : 'text-slate-700 hover:bg-white'
                                            }`}
                                        >
                                            <FileText size={16} />
                                            <span>شيك</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setPaymentMethod('MULTIPLE')}
                                            className={`py-2.5 px-1 rounded-lg text-xs font-black transition-all flex flex-col items-center gap-0.5 ${
                                                paymentMethod === 'MULTIPLE'
                                                    ? 'bg-slate-800 text-white shadow-sm'
                                                    : 'text-slate-700 hover:bg-white'
                                            }`}
                                        >
                                            <CreditCard size={16} />
                                            <span>مجزأ</span>
                                        </button>
                                    </div>
                                </div>

                                {/* 1.5. Customer Balance Deduction Panel (when CUSTOMER_BALANCE is selected) */}
                                {paymentMethod === 'CUSTOMER_BALANCE' && selectedCustomer && (
                                    <div className="bg-teal-50/90 border-2 border-teal-300 p-3.5 rounded-xl space-y-2.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-black text-teal-950 flex items-center gap-1.5">
                                                <Wallet size={15} className="text-teal-700" />
                                                <span>سداد بالخصم من رصيد العميل ({selectedCustomer.name})</span>
                                            </span>
                                            <span className="font-mono font-black text-teal-800 bg-white border border-teal-200 px-2 py-0.5 rounded-lg">
                                                المتاح: {availableCustomerBalance.toLocaleString()} ج.س
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div>
                                                <label className="text-[11px] font-black text-teal-900 block mb-1">
                                                    المبلغ المخصوم من رصيد العميل (ج.س):
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max={Math.min(finalTotal, availableCustomerBalance)}
                                                    value={balanceDeductInput}
                                                    onChange={(e) => setBalanceDeductInput(e.target.value)}
                                                    className="h-10 w-full text-sm font-black bg-white border-2 border-teal-400 focus:border-teal-600 rounded-xl px-3 outline-none font-mono text-teal-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[11px] font-black text-teal-900 block mb-1">
                                                    رصيد العميل المتبقي بعد الفاتورة:
                                                </label>
                                                <div className="h-10 flex items-center px-3 rounded-xl font-black text-sm font-mono bg-white border border-teal-200 text-emerald-700">
                                                    {Math.max(0, availableCustomerBalance - directBalanceNum).toLocaleString()} ج.س
                                                </div>
                                            </div>
                                        </div>

                                        {remainingAmount > 0 && (
                                            <div className="bg-amber-50 border border-amber-300 rounded-lg p-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-950 font-bold">
                                                <span>
                                                    المبلغ المخصوم أقل من إجمالي الفاتورة بـ <strong className="font-mono">{remainingAmount.toLocaleString()} ج.س</strong> (سيُقيد كآجل، أو يمكنك إكماله كاش/بنكك).
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSplitBalance(String(directBalanceNum))
                                                        setPaymentMethod('MULTIPLE')
                                                    }}
                                                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-black text-[10px] shrink-0"
                                                >
                                                    إكمال المتبقي كاش / بنكك (مجزأ) ←
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* 2. Discount, Paid Now & Remaining Grid */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div>
                                        <label className="text-[11px] font-black text-slate-600 block mb-1">خصم إضافي (ج.س):</label>
                                        <input
                                            type="number"
                                            min="0"
                                            placeholder="0"
                                            value={discount}
                                            onChange={e => setDiscount(e.target.value)}
                                            className="h-10 w-full text-sm font-black bg-slate-50 border border-slate-300 rounded-xl px-3 outline-none focus:bg-white focus:border-blue-500 font-mono"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[11px] font-black text-slate-600 block mb-1">المدفوع الآن (ج.س):</label>
                                        {paymentMethod === 'CREDIT' ? (
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="0"
                                                value={paidAmountInput}
                                                onChange={(e) => setPaidAmountInput(e.target.value)}
                                                className="h-10 w-full text-sm font-black bg-white border-2 border-amber-400 rounded-xl px-3 outline-none focus:border-amber-600 font-mono"
                                            />
                                        ) : (
                                            <div className="h-10 flex items-center px-3 rounded-xl font-black text-sm font-mono bg-slate-100 text-slate-800 border border-slate-200">
                                                {effectivePaidAmount.toLocaleString()} ج.س
                                            </div>
                                        )}
                                    </div>

                                    <div>
                                        <label className="text-[11px] font-black text-slate-600 block mb-1">
                                            {overpaymentSurplus > 0 ? 'فائض دائن للعميل:' : 'المتبقي (آجل):'}
                                        </label>
                                        <div className={`h-10 flex items-center px-3 rounded-xl font-black text-sm font-mono whitespace-nowrap border ${
                                            overpaymentSurplus > 0
                                                ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                                : remainingAmount > 0
                                                ? 'bg-red-50 text-red-600 border-red-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}>
                                            {overpaymentSurplus > 0
                                                ? `+${overpaymentSurplus.toLocaleString()} ج.س`
                                                : remainingAmount > 0
                                                ? `${remainingAmount.toLocaleString()} ج.س`
                                                : '0 ج.س (خالص)'}
                                        </div>
                                    </div>
                                </div>

                                {/* 2.5. Floating Credit Pricing Selector (Shown whenever there is a remaining credit balance!) */}
                                {(remainingAmount > 0 || normalizedPaymentMethod === 'CREDIT') && (
                                    <div className="bg-amber-50/90 border-2 border-amber-300 p-3 rounded-xl space-y-2 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                            <span className="font-black text-amber-950">نظام تسعير المبلغ الآجل (عند السداد لاحقاً):</span>
                                            {creditPricingMode === 'FLOATING_USD' && exchangeRate > 0 && remainingAmount > 0 && (
                                                <span className="font-mono font-black text-[11px] bg-blue-600 text-white px-2 py-0.5 rounded-md">
                                                    المتبقي بالدولار: ${(remainingAmount / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </span>
                                            )}
                                            {creditPricingMode === 'FLOATING_AED' && aedExchangeRate > 0 && remainingAmount > 0 && (
                                                <span className="font-mono font-black text-[11px] bg-teal-600 text-white px-2 py-0.5 rounded-md">
                                                    المتبقي بالدرهم: {(remainingAmount / aedExchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} د.إ (بسعر {aedExchangeRate.toLocaleString()})
                                                </span>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setCreditPricingMode('FIXED')}
                                                className={`p-2 rounded-xl border text-right transition-all ${
                                                    creditPricingMode === 'FIXED'
                                                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                                        : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/50'
                                                }`}
                                            >
                                                <div className="font-black text-[11px]">ثابت (جنيه)</div>
                                                <div className={`text-[10px] mt-0.5 ${creditPricingMode === 'FIXED' ? 'text-slate-300' : 'text-slate-500'}`}>
                                                    بسعر يوم البيع
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setCreditPricingMode('FLOATING_USD')}
                                                className={`p-2 rounded-xl border text-right transition-all ${
                                                    creditPricingMode === 'FLOATING_USD'
                                                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                                        : 'bg-white text-slate-700 border-amber-200 hover:bg-blue-50'
                                                }`}
                                            >
                                                <div className="font-black text-[11px]">متحرك (دولار)</div>
                                                <div className={`text-[10px] mt-0.5 ${creditPricingMode === 'FLOATING_USD' ? 'text-blue-100' : 'text-slate-500'}`}>
                                                    سعر الدولار يوم السداد
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setCreditPricingMode('FLOATING_AED')}
                                                className={`p-2 rounded-xl border text-right transition-all ${
                                                    creditPricingMode === 'FLOATING_AED'
                                                        ? 'bg-teal-600 text-white border-teal-700 shadow-xs'
                                                        : 'bg-white text-slate-700 border-amber-200 hover:bg-teal-50'
                                                }`}
                                            >
                                                <div className="font-black text-[11px]">متحرك (درهم)</div>
                                                <div className={`text-[10px] mt-0.5 ${creditPricingMode === 'FLOATING_AED' ? 'text-teal-100' : 'text-slate-500'}`}>
                                                    سعر الدرهم يوم السداد
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setCreditPricingMode('FLOATING_ITEM_PRICE')}
                                                className={`p-2 rounded-xl border text-right transition-all ${
                                                    creditPricingMode === 'FLOATING_ITEM_PRICE'
                                                        ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                                                        : 'bg-white text-slate-700 border-amber-200 hover:bg-purple-50'
                                                }`}
                                            >
                                                <div className="font-black text-[11px]">متحرك (صنف)</div>
                                                <div className={`text-[10px] mt-0.5 ${creditPricingMode === 'FLOATING_ITEM_PRICE' ? 'text-purple-100' : 'text-slate-500'}`}>
                                                    سعر الأصناف يوم السداد
                                                </div>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* 3. Currency & Exchange Rate Bar */}
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-black text-slate-600">العملة:</span>
                                        {(['SDG', 'USD', 'AED'] as const).map(curr => (
                                            <button
                                                key={curr}
                                                type="button"
                                                onClick={() => {
                                                    setCurrency(curr)
                                                    if (curr === 'USD' && exchangeRate > 0) setCurrencyRate(exchangeRate.toString())
                                                    else if (curr === 'AED' && aedExchangeRate > 0) setCurrencyRate(aedExchangeRate.toString())
                                                    else if (curr === 'SDG') setCurrencyRate('1')
                                                }}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                                                    currency === curr
                                                        ? 'bg-indigo-600 text-white shadow-2xs'
                                                        : 'text-slate-600 hover:bg-slate-200'
                                                }`}
                                            >
                                                {curr === 'SDG' ? 'جنيه سوداني' : curr === 'USD' ? 'دولار (USD)' : 'درهم (AED)'}
                                            </button>
                                        ))}
                                    </div>

                                    {currency !== 'SDG' && (
                                        <div className="flex items-center gap-1.5 font-mono text-xs">
                                            <span className="text-slate-500 text-[11px] font-sans font-bold">سعر الصرف:</span>
                                            <input
                                                type="number"
                                                value={currencyRate}
                                                onChange={(e) => setCurrencyRate(e.target.value)}
                                                className="w-20 text-center text-xs font-black border border-slate-300 rounded-lg px-1.5 py-1 bg-white"
                                            />
                                            <span className="font-black text-indigo-700">
                                                = {((finalTotal / (parseFloat(currencyRate) || 1))).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency === 'USD' ? 'USD' : 'د.إ'}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* 4. Split Payment Controls (when MULTIPLE is selected) */}
                                {paymentMethod === 'MULTIPLE' && (
                                    <div className="bg-slate-50 border border-slate-300 p-3 rounded-xl space-y-2 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-black text-slate-800">توزيع مبالغ الدفع المجزأ:</span>
                                            {remainingAmount > 0 && (
                                                <span className="text-[11px] font-bold text-amber-700 font-mono">
                                                    متبقي للتوزيع: {remainingAmount.toLocaleString()} ج.س
                                                </span>
                                            )}
                                        </div>
                                        <div className={`grid ${availableCustomerBalance > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2`}>
                                            <div>
                                                <div className="flex justify-between items-center mb-1">
                                                    <label className="text-[11px] font-bold text-slate-600">كاش</label>
                                                    {remainingAmount > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSplitCash(String((parseFloat(splitCash) || 0) + remainingAmount))}
                                                            className="text-[10px] font-bold text-blue-600 hover:underline"
                                                        >
                                                            +المتبقي
                                                        </button>
                                                    )}
                                                </div>
                                                <input
                                                    type="number"
                                                    value={splitCash}
                                                    onChange={(e) => setSplitCash(e.target.value)}
                                                    placeholder="0"
                                                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg text-xs font-black font-mono outline-none focus:border-blue-500"
                                                />
                                            </div>
                                            <div>
                                                <div className="flex justify-between items-center mb-1">
                                                    <label className="text-[11px] font-bold text-slate-600">بنكك / تحويل</label>
                                                    {remainingAmount > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSplitBank(String((parseFloat(splitBank) || 0) + remainingAmount))}
                                                            className="text-[10px] font-bold text-blue-600 hover:underline"
                                                        >
                                                            +المتبقي
                                                        </button>
                                                    )}
                                                </div>
                                                <input
                                                    type="number"
                                                    value={splitBank}
                                                    onChange={(e) => setSplitBank(e.target.value)}
                                                    placeholder="0"
                                                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg text-xs font-black font-mono outline-none focus:border-blue-500"
                                                />
                                            </div>
                                            <div>
                                                <div className="flex justify-between items-center mb-1">
                                                    <label className="text-[11px] font-bold text-slate-600">شيك</label>
                                                    {remainingAmount > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSplitCheque(String((parseFloat(splitCheque) || 0) + remainingAmount))}
                                                            className="text-[10px] font-bold text-blue-600 hover:underline"
                                                        >
                                                            +المتبقي
                                                        </button>
                                                    )}
                                                </div>
                                                <input
                                                    type="number"
                                                    value={splitCheque}
                                                    onChange={(e) => setSplitCheque(e.target.value)}
                                                    placeholder="0"
                                                    className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg text-xs font-black font-mono outline-none focus:border-blue-500"
                                                />
                                            </div>
                                            {availableCustomerBalance > 0 && (
                                                <div>
                                                    <div className="flex justify-between items-center mb-1">
                                                        <label className="text-[11px] font-bold text-teal-700">خصم من الرصيد</label>
                                                        {remainingAmount > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextBal = Math.min(availableCustomerBalance, splitBalanceNum + remainingAmount)
                                                                    setSplitBalance(String(nextBal))
                                                                }}
                                                                className="text-[10px] font-bold text-teal-700 hover:underline"
                                                            >
                                                                +المتاح
                                                            </button>
                                                        )}
                                                    </div>
                                                    <input
                                                        type="number"
                                                        max={availableCustomerBalance}
                                                        value={splitBalance}
                                                        onChange={(e) => setSplitBalance(e.target.value)}
                                                        placeholder="0"
                                                        className="w-full h-9 px-2 bg-teal-50/60 border border-teal-300 rounded-lg text-xs font-black font-mono outline-none focus:border-teal-600 text-teal-900"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* 5. Bank Transfer Panel (Spacious, with Live Same-Day Last-5-Digits Duplicate Detection) */}
                                {(paymentMethod === 'BANK' || (paymentMethod === 'MULTIPLE' && ((parseFloat(splitBank) || 0) > 0 || totalBankTransfers > 0))) && (
                                    <div className="bg-blue-50/90 border border-blue-200 p-3 rounded-xl space-y-2.5">
                                        <div className="flex justify-between items-center text-xs font-black text-blue-950">
                                            <span>إشعارات التحويل البنكي (فحص فوري لآخر 5 أرقام + تاريخ اليوم):</span>
                                            <button
                                                type="button"
                                                onClick={addBankTransfer}
                                                className="text-[11px] font-black text-blue-700 bg-white border border-blue-300 px-2.5 py-1 rounded-lg shadow-2xs hover:bg-blue-100 transition-colors"
                                            >
                                                + إشعار إضافي
                                            </button>
                                        </div>

                                        {bankTransfers.map((t, tIdx) => {
                                            const checkState = receiptChecks[t.id]
                                            const isDup = Boolean(checkState?.isDuplicate || checkState?.intraDuplicate)
                                            const isClean = Boolean(checkState?.validFormat && !checkState?.checking && !isDup)

                                            return (
                                                <div
                                                    key={t.id}
                                                    className={`p-2.5 rounded-xl border transition-all text-xs space-y-2 ${
                                                        isDup
                                                            ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20'
                                                            : t.destinationType === 'SUPPLIER'
                                                            ? 'bg-purple-50/70 border-purple-400'
                                                            : isClean
                                                            ? 'bg-emerald-50/60 border-emerald-400'
                                                            : 'bg-white border-blue-200'
                                                    }`}
                                                >
                                                    {/* Transfer Destination Selector: Company Bank vs Direct-to-Supplier */}
                                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80">
                                                        <span className="text-[10px] font-black text-slate-600">وجهة التحويل #{tIdx + 1}:</span>
                                                        <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    updateBankTransfer(t.id, 'destinationType', 'COMPANY')
                                                                    updateBankTransfer(t.id, 'supplierId', '')
                                                                }}
                                                                className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                                                    t.destinationType !== 'SUPPLIER'
                                                                        ? 'bg-blue-600 text-white shadow-2xs'
                                                                        : 'text-slate-600 hover:bg-white'
                                                                }`}
                                                            >
                                                                حساب الشركة
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateBankTransfer(t.id, 'destinationType', 'SUPPLIER')}
                                                                className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                                                    t.destinationType === 'SUPPLIER'
                                                                        ? 'bg-purple-600 text-white shadow-2xs'
                                                                        : 'text-purple-800 hover:bg-purple-100'
                                                                }`}
                                                            >
                                                                حساب مورد مباشرة
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {t.destinationType === 'SUPPLIER' && (
                                                        <div className="bg-purple-100/70 border border-purple-300 rounded-lg p-2 space-y-1.5">
                                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                                                <label className="text-[10px] font-black text-purple-950">
                                                                    المورد المستفيد من التحويل المباشر *:
                                                                </label>
                                                                <span className="text-[9.5px] font-bold text-purple-800">
                                                                    يُقيد تلقائياً في حساب المورد ولا يدخل رصيد بنك الشركة
                                                                </span>
                                                            </div>
                                                            <select
                                                                value={t.supplierId || ''}
                                                                onChange={(e) => updateBankTransfer(t.id, 'supplierId', e.target.value)}
                                                                className="w-full h-9 text-xs font-black px-2.5 bg-white border-2 border-purple-300 focus:border-purple-600 rounded-lg outline-none text-purple-950"
                                                            >
                                                                <option value="">-- اختر المورد / المصنع المحوَّل له --</option>
                                                                {registeredSuppliers.map(sup => (
                                                                    <option key={sup.id} value={sup.id}>
                                                                        {sup.name}{sup.company ? ` (${sup.company})` : ''}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                    )}

                                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                                        <div className="sm:col-span-5">
                                                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">البنك / التطبيق #{tIdx + 1}</label>
                                                            <select
                                                                value={t.bankName}
                                                                onChange={(e) => updateBankTransfer(t.id, 'bankName', e.target.value)}
                                                                className="w-full h-9 text-xs font-bold px-2 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                                                            >
                                                                {POPULAR_BANKS.map(b => (
                                                                    <option key={b} value={b}>{b}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <div className="sm:col-span-4">
                                                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">آخر 5 أرقام من الإشعار</label>
                                                            <input
                                                                type="text"
                                                                value={t.bankRef}
                                                                onChange={(e) => {
                                                                    setServerDuplicateError(null)
                                                                    updateBankTransfer(t.id, 'bankRef', e.target.value)
                                                                }}
                                                                placeholder="مثال: 04821"
                                                                className={`w-full h-9 text-xs font-black px-2.5 border rounded-lg outline-none font-mono ${
                                                                    isDup
                                                                        ? 'bg-white border-rose-500 text-rose-800'
                                                                        : isClean
                                                                        ? 'bg-white border-emerald-500 text-emerald-900'
                                                                        : 'bg-slate-50 border-slate-200 focus:bg-white focus:border-blue-500'
                                                                }`}
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-3">
                                                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">المبلغ (ج.س)</label>
                                                            <div className="flex items-center gap-1">
                                                                <input
                                                                    type="number"
                                                                    value={t.amount}
                                                                    onChange={(e) => updateBankTransfer(t.id, 'amount', e.target.value)}
                                                                    placeholder={bankTransfers.length === 1 ? `${paymentMethod === 'MULTIPLE' ? (parseFloat(splitBank) || finalTotal) : finalTotal}` : 'المبلغ...'}
                                                                    className="w-full h-9 text-xs font-black px-2 bg-slate-50 border border-slate-200 rounded-lg outline-none font-mono focus:bg-white focus:border-blue-500"
                                                                />
                                                                {bankTransfers.length > 1 && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => removeBankTransfer(t.id)}
                                                                        className="text-red-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50"
                                                                        title="حذف هذا الإشعار"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {t.bankName === 'أخرى (تحديد يدوي)' && (
                                                        <input
                                                            type="text"
                                                            value={t.customBankName}
                                                            onChange={(e) => updateBankTransfer(t.id, 'customBankName', e.target.value)}
                                                            placeholder="اكتب اسم البنك يدوياً..."
                                                            className="w-full h-8 text-xs font-bold px-2.5 bg-white border border-blue-200 rounded-lg outline-none focus:border-blue-500"
                                                        />
                                                    )}

                                                    {/* Live Duplicate Status Indicator */}
                                                    {checkState?.checking && (
                                                        <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5 px-1">
                                                            <RefreshCw size={12} className="animate-spin" />
                                                            <span>جاري التحقق من عدم تكرار رقم الإشعار اليوم...</span>
                                                        </div>
                                                    )}

                                                    {isClean && (
                                                        <div className="text-[11px] font-black text-emerald-700 flex flex-wrap items-center gap-1.5 px-1">
                                                            <Check size={14} className="text-emerald-600 shrink-0" />
                                                            <span>
                                                                إشعار صالح لليوم ({checkState?.normalizedRef})
                                                                {checkState?.usedOnDifferentDay && checkState?.previousDayReceipt
                                                                    ? ` — (تكرر في يوم سابق ${checkState.previousDayReceipt.receiptDate} وهذا مسموح)`
                                                                    : ' — غير مستخدم اليوم في أي فرع'}
                                                            </span>
                                                        </div>
                                                    )}

                                                    {checkState?.intraDuplicate && (
                                                        <div className="bg-rose-100 border border-rose-300 text-rose-900 rounded-lg p-2 text-[11px] font-black flex items-center gap-1.5">
                                                            <AlertTriangle size={14} className="text-rose-700 shrink-0" />
                                                            <span>تنبيه: قمت بإدخال نفس آخر 5 أرقام ({checkState.normalizedRef}) مرتين داخل هذه الفاتورة!</span>
                                                        </div>
                                                    )}

                                                    {checkState?.isDuplicate && !checkState?.intraDuplicate && checkState.existingReceipt && (
                                                        <div className="bg-rose-600 text-white rounded-xl p-2.5 text-xs space-y-1.5 shadow-sm">
                                                            <div className="flex items-center justify-between gap-2 font-black flex-wrap">
                                                                <span className="flex items-center gap-1.5">
                                                                    <AlertTriangle size={15} />
                                                                    <span>إشعار مكرر اليوم ({checkState.existingReceipt.receiptDate}) — آخر 5 أرقام ({checkState.existingReceipt.normalizedRef})!</span>
                                                                </span>
                                                                {checkState.existingReceipt.saleId && (
                                                                    <Link
                                                                        href={`/sales/${checkState.existingReceipt.saleId}`}
                                                                        target="_blank"
                                                                        className="underline bg-white/20 hover:bg-white/30 px-2.5 py-0.5 rounded-md text-[11px]"
                                                                    >
                                                                        فتح الفاتورة #{checkState.existingReceipt.invoiceNumber || checkState.existingReceipt.saleId} ↗
                                                                    </Link>
                                                                )}
                                                            </div>
                                                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] bg-rose-950/35 p-2 rounded-lg font-bold">
                                                                <span>العميل: {checkState.existingReceipt.customerName}</span>
                                                                <span>المبلغ: {Number(checkState.existingReceipt.amount).toLocaleString()} ج.س</span>
                                                                <span>الفرع: {checkState.existingReceipt.branchName}</span>
                                                                <span>التاريخ: {new Date(checkState.existingReceipt.createdAt).toLocaleDateString('ar-SD')}</span>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )
                                        })}

                                        {/* Bank Transfers Mismatch Blocker (Split Payment) */}
                                        {hasBankSplitMismatch && (
                                            <div className="bg-rose-600 text-white p-3 rounded-xl text-xs space-y-2 shadow-sm border border-rose-700">
                                                <div className="flex items-start gap-2 font-black">
                                                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                                                    <span>
                                                        {bankSplitDiff > 0
                                                            ? `عدم تطابق: مجموع الإشعارات المدخلة (${totalBankTransfers.toLocaleString()} ج.س) أقل من مبلغ التحويل البنكي المدخل أعلاه (${splitBankNum.toLocaleString()} ج.س) بفارق ${bankSplitDiff.toLocaleString()} ج.س!`
                                                            : `عدم تطابق: مجموع الإشعارات المدخلة (${totalBankTransfers.toLocaleString()} ج.س) أكبر من مبلغ التحويل البنكي المدخل أعلاه (${splitBankNum.toLocaleString()} ج.س) بفارق ${Math.abs(bankSplitDiff).toLocaleString()} ج.س!`}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {bankSplitDiff > 0 ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => addBankTransferWithAmount(bankSplitDiff)}
                                                                className="px-2.5 py-1 bg-white text-rose-800 hover:bg-rose-50 rounded-lg text-[11px] font-black shadow-2xs"
                                                            >
                                                                + إضافة إشعار بالفرق ({bankSplitDiff.toLocaleString()} ج.س)
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setSplitBank(String(Math.round(totalBankTransfers)))}
                                                                className="px-2.5 py-1 bg-rose-900/70 hover:bg-rose-950 text-white border border-white/30 rounded-lg text-[11px] font-black"
                                                            >
                                                                اعتماد مجموع الإشعارات ({totalBankTransfers.toLocaleString()} ج.س) فقط
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSplitBank(String(Math.round(totalBankTransfers)))}
                                                            className="px-2.5 py-1 bg-white text-rose-800 hover:bg-rose-50 rounded-lg text-[11px] font-black shadow-2xs"
                                                        >
                                                            تحديث خانة التحويل البنكي إلى {totalBankTransfers.toLocaleString()} ج.س
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Partial Bank Transfer Notice (when BANK receipts < invoice total) */}
                                        {paymentMethod === 'BANK' && hasAnyExplicitTransferAmount && remainingAmount > 0 && (
                                            <div className="bg-amber-50 border border-amber-400 text-amber-950 p-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
                                                <span className="font-black">
                                                    سداد جزئي: مجموع الإشعارات ({totalBankTransfers.toLocaleString()} ج.س) أقل من الفاتورة — ستُحفظ كـ «آجل» بمتبقي {remainingAmount.toLocaleString()} ج.س.
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => addBankTransferWithAmount(remainingAmount)}
                                                    className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-black shrink-0"
                                                >
                                                    + إضافة إشعار بالفرق ({remainingAmount.toLocaleString()})
                                                </button>
                                            </div>
                                        )}

                                        {/* Overpayment Surplus Live Badge */}
                                        {overpaymentSurplus > 0 && (
                                            <div className="bg-indigo-600 text-white px-3 py-2 rounded-xl text-xs font-black flex justify-between items-center shadow-xs">
                                                <span>المتبقي للعميل (فائض سداد دائن يُحفظ تلقائياً):</span>
                                                <span className="font-mono text-sm">+{overpaymentSurplus.toLocaleString()} ج.س</span>
                                            </div>
                                        )}

                                        {serverDuplicateError?.duplicateDetails && !hasBlockingDuplicateReceipt && (
                                            <div className="bg-rose-600 text-white p-2.5 rounded-xl text-xs font-bold">
                                                تم رفض الحفظ لتكرار الإشعار رقم ({serverDuplicateError.duplicateDetails.rawRef}) المسجل في فاتورة #{serverDuplicateError.duplicateDetails.invoiceNumber || serverDuplicateError.duplicateDetails.saleId}.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Auto-Classification Info Notice when MULTIPLE has only 1 active method */}
                                {paymentMethod === 'MULTIPLE' && normalizedPaymentMethod !== 'MULTIPLE' && !hasBankSplitMismatch && (
                                    <div className="bg-indigo-50 border border-indigo-200 text-indigo-950 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2">
                                        <span>ℹ️</span>
                                        <span>
                                            {normalizedPaymentMethod === 'CREDIT'
                                                ? 'لم يتم إدخال مبالغ مدفوعة بعد — ستُحفظ الفاتورة كـ «بيع آجل بالكامل».'
                                                : `تم إدخال وسيلة دفع واحدة فقط (${normalizedPaymentMethod === 'CUSTOMER_BALANCE' ? 'خصم من رصيد العميل' : normalizedPaymentMethod === 'BANK' ? 'تحويل بنكي' : normalizedPaymentMethod === 'CASH' ? 'كاش' : 'شيك'}) — ستُصنّف الفاتورة تلقائياً كـ «${normalizedPaymentMethod === 'CUSTOMER_BALANCE' ? 'خصم من رصيد العميل' : normalizedPaymentMethod === 'BANK' ? 'تحويل بنكي' : normalizedPaymentMethod === 'CASH' ? 'نقداً كاش' : 'شيك مصرفي'}» وليس سداداً مجزأً${remainingAmount > 0 ? ` مع تقييد المتبقي (${remainingAmount.toLocaleString()} ج.س) كآجل` : ''}.`}
                                        </span>
                                    </div>
                                )}

                                {/* 6. Cheque Details Panel */}
                                {(paymentMethod === 'CHEQUE' || (paymentMethod === 'MULTIPLE' && (parseFloat(splitCheque) || 0) > 0)) && (
                                    <div className="bg-purple-50/90 border border-purple-200 p-3 rounded-xl space-y-2 text-xs">
                                        <span className="font-black text-purple-900 block">تفاصيل الشيك:</span>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <input
                                                type="text"
                                                value={chequeNumber}
                                                onChange={(e) => setChequeNumber(e.target.value)}
                                                placeholder="رقم الشيك..."
                                                className="h-9 px-2.5 bg-white border border-purple-200 rounded-lg text-xs font-mono font-bold outline-none focus:border-purple-500"
                                            />
                                            <input
                                                type="text"
                                                value={chequeBank}
                                                onChange={(e) => setChequeBank(e.target.value)}
                                                placeholder="اسم بنك الشيك..."
                                                className="h-9 px-2.5 bg-white border border-purple-200 rounded-lg text-xs font-bold outline-none focus:border-purple-500"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Below-Cost Guard inside Checkout Modal */}
                        {belowCostList.length > 0 && (
                            <div
                                className={`px-4 sm:px-5 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs ${
                                    canSellBelowCost
                                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                                        : 'bg-rose-50 border-rose-200 text-rose-900'
                                }`}
                            >
                                <div className="flex items-center gap-2 font-bold">
                                    <AlertTriangle size={15} className={canSellBelowCost ? 'text-amber-600' : 'text-rose-600'} />
                                    <span>
                                        {canSellBelowCost
                                            ? `تنبيه: يوجد ${belowCostList.length} صنف أقل من التكلفة (إجمالي الفرق: ${totalBelowCostLoss.toLocaleString()} ج.س)`
                                            : `ممنوع الاعتماد: يوجد ${belowCostList.length} صنف أقل من التكلفة الحقيقية ولا تملك صلاحية البيع بالخسارة.`}
                                    </span>
                                </div>
                                {canSellBelowCost && (
                                    <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                                        <input
                                            type="checkbox"
                                            checked={confirmBelowCost}
                                            onChange={e => setConfirmBelowCost(e.target.checked)}
                                            className="w-4 h-4 rounded accent-amber-600"
                                        />
                                        <span>تأكيد البيع بأقل من التكلفة</span>
                                    </label>
                                )}
                            </div>
                        )}

                        {/* Sticky Modal Footer */}
                        <div className="shrink-0 bg-slate-100 border-t border-slate-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setShowCheckoutModal(false)}
                                    disabled={loading}
                                    className="h-11 px-4 text-xs font-bold border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                >
                                    رجوع للسلة
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleSubmit('QUOTATION')}
                                    disabled={loading || cart.length === 0}
                                    className="h-11 px-3 text-xs font-bold border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                                >
                                    <FileText size={15} />
                                    <span>عرض سعر</span>
                                </Button>
                            </div>

                            <Button
                                type="button"
                                onClick={() => handleSubmit(remainingAmount > 0 || normalizedPaymentMethod === 'CREDIT' ? 'CREDIT' : 'PAID')}
                                disabled={loading || cart.length === 0 || hasBlockingDuplicateReceipt || hasBankSplitMismatch || hasBelowCostBlock}
                                className={`flex-1 sm:flex-none sm:min-w-[310px] h-11 px-6 text-sm font-black transition-all shadow-md active:scale-98 ${
                                    hasBlockingDuplicateReceipt || hasBankSplitMismatch || hasBelowCostBlock
                                        ? 'bg-rose-700 text-white opacity-90 cursor-not-allowed'
                                        : remainingAmount > 0 || normalizedPaymentMethod === 'CREDIT'
                                        ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                        : normalizedPaymentMethod === 'CUSTOMER_BALANCE'
                                        ? 'bg-teal-600 hover:bg-teal-700 text-white'
                                        : normalizedPaymentMethod === 'CASH'
                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                        : normalizedPaymentMethod === 'BANK'
                                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                        : normalizedPaymentMethod === 'CHEQUE'
                                        ? 'bg-purple-600 hover:bg-purple-700 text-white'
                                        : 'bg-slate-800 hover:bg-slate-900 text-white'
                                }`}
                            >
                                {loading ? 'جاري حفظ الفاتورة...' : hasBlockingDuplicateReceipt ? (
                                    'إشعار بنكي مكرر — لا يمكن الاعتماد'
                                ) : hasBankSplitMismatch ? (
                                    'مبالغ الإشعارات لا تطابق التحويل البنكي'
                                ) : remainingAmount > 0 ? (
                                    normalizedPaymentMethod === 'CUSTOMER_BALANCE'
                                        ? `خصم من الرصيد (${effectivePaidAmount.toLocaleString()} ج.س) والمتبقي ${remainingAmount.toLocaleString()} ج.س آجل`
                                        : normalizedPaymentMethod === 'BANK'
                                        ? `اعتماد تحويل بنكي جزئي (متبقي ${remainingAmount.toLocaleString()} ج.س آجل)`
                                        : normalizedPaymentMethod === 'MULTIPLE'
                                        ? `اعتماد سداد مجزأ جزئي (متبقي ${remainingAmount.toLocaleString()} ج.س آجل)`
                                        : `اعتماد البيع الآجل (متبقي ${remainingAmount.toLocaleString()} ج.س)`
                                ) : (
                                    normalizedPaymentMethod === 'CUSTOMER_BALANCE'
                                        ? `اعتماد الخصم من رصيد العميل (${effectivePaidAmount.toLocaleString()} ج.س)`
                                        : normalizedPaymentMethod === 'CASH'
                                        ? `اعتماد السداد النقدي (${finalTotal.toLocaleString()} ج.س)`
                                        : normalizedPaymentMethod === 'BANK'
                                        ? `اعتماد التحويل البنكي (${effectivePaidAmount.toLocaleString()} ج.س)`
                                        : normalizedPaymentMethod === 'CHEQUE'
                                        ? `اعتماد السداد بالشيك (${finalTotal.toLocaleString()} ج.س)`
                                        : `اعتماد السداد المجزأ (${effectivePaidAmount.toLocaleString()} ج.س)`
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Offline Success Dialog Modal */}
            {showOfflineSuccessModal && offlineSavedSale && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 print:hidden animate-fade-in">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col p-5 sm:p-6 space-y-4 border border-slate-200 animate-slide-up">
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-emerald-100 text-emerald-700 rounded-2xl shrink-0">
                                <CheckCircle size={32} />
                            </div>
                            <div>
                                <h3 className="text-base sm:text-lg font-black text-slate-900">تم حفظ الفاتورة بنجاح محلياً!</h3>
                                <p className="text-xs text-slate-500 font-bold">تم الحفظ في ذاكرة الجهاز (وضع عدم الاتصال / أوفلاين)</p>
                            </div>
                        </div>

                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
                            <div className="flex justify-between font-bold">
                                <span className="text-slate-600">رقم الفاتورة المؤقت:</span>
                                <span className="font-mono text-blue-700 font-black">{offlineSavedSale.localId}</span>
                            </div>
                            <div className="flex justify-between font-bold">
                                <span className="text-slate-600">العميل:</span>
                                <span className="text-slate-900 font-bold">{offlineSavedSale.customer}</span>
                            </div>
                            <div className="flex justify-between font-bold">
                                <span className="text-slate-600">إجمالي الفاتورة:</span>
                                <span className="text-slate-900 font-mono font-black">{offlineSavedSale.total.toLocaleString()} ج.س</span>
                            </div>
                            <div className="flex justify-between font-bold">
                                <span className="text-slate-600">عدد الأصناف:</span>
                                <span className="text-slate-900 font-mono font-bold">{offlineSavedSale.itemsCount} قطعة</span>
                            </div>
                        </div>

                        <div className="bg-amber-50 border border-amber-200 text-amber-950 p-3 rounded-xl text-xs font-bold flex items-start gap-2">
                            <UploadCloud size={18} className="text-amber-700 shrink-0 mt-0.5" />
                            <span>سيقوم النظام تلقائياً برفع هذه الفاتورة ومزامنتها مع الخادم وتحديث المخزون الرئيسي فور عودة الإنترنت.</span>
                        </div>

                        <div className="flex flex-col gap-2 pt-1">
                            <Button
                                onClick={() => window.print()}
                                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2.5 flex items-center justify-center gap-2 shadow-xs"
                            >
                                <Printer size={16} />
                                <span>طباعة إيصال استلام محلي فوري</span>
                            </Button>
                            <Button
                                onClick={() => {
                                    setShowOfflineSuccessModal(false)
                                    setOfflineSavedSale(null)
                                }}
                                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5"
                            >
                                <span>مواصلة وإصدار فاتورة جديدة</span>
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Offline Invoice Printable Container (Screen Hidden, Print Only) */}
            {offlineSavedSale && (
                <div className="hidden print:block p-8 font-sans max-w-2xl mx-auto text-slate-900" dir="rtl">
                    <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                        <h1 className="text-2xl font-black">المصنع السوداني الماليزي</h1>
                        <p className="text-sm font-bold text-slate-700">
                            {branches.find(b => b.id === activeBranchId)?.name || 'فرع البيع'} — إذن استلام محلي (أوفلاين - حفظ مؤقت)
                        </p>
                        <div className="flex justify-between items-center text-xs mt-3 font-bold border-t pt-2">
                            <span>رقم الإذن: <strong className="font-mono text-sm">{offlineSavedSale.localId}</strong></span>
                            <span>التاريخ: {new Date(offlineSavedSale.createdAt).toLocaleDateString('ar-SD')}</span>
                            <span>الوقت: {new Date(offlineSavedSale.createdAt).toLocaleTimeString('ar-SD')}</span>
                        </div>
                    </div>

                    <div className="mb-4 text-sm font-bold">
                        <p><strong>العميل:</strong> {offlineSavedSale.customer}</p>
                    </div>

                    <table className="w-full text-right border-collapse border border-slate-300 text-sm mb-4">
                        <thead>
                            <tr className="bg-slate-100 border-b border-slate-300">
                                <th className="p-2 border border-slate-300">#</th>
                                <th className="p-2 border border-slate-300">الصنف</th>
                                <th className="p-2 border border-slate-300">الكمية</th>
                                <th className="p-2 border border-slate-300">السعر</th>
                                <th className="p-2 border border-slate-300">الإجمالي</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(offlineSavedSale.payload?.items || []).map((it: any, idx: number) => (
                                <tr key={idx} className="border-b border-slate-200">
                                    <td className="p-2 border border-slate-300 font-mono">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{it.name || `صنف #${it.productId}`}</td>
                                    <td className="p-2 border border-slate-300 font-bold font-mono">{it.quantity}</td>
                                    <td className="p-2 border border-slate-300 font-mono">{Number(it.price).toLocaleString()}</td>
                                    <td className="p-2 border border-slate-300 font-mono font-bold">{(it.quantity * it.price).toLocaleString()}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="bg-slate-50 font-black border-t-2 border-slate-400">
                                <td colSpan={4} className="p-2 text-left">الإجمالي الصافي:</td>
                                <td className="p-2 font-mono">{offlineSavedSale.total.toLocaleString()} ج.س</td>
                            </tr>
                        </tfoot>
                    </table>

                    <div className="border-t border-slate-300 pt-3 text-xs text-slate-500 text-center">
                        هذا الإيصال تم حفظه محلياً في وضع عدم الاتصال بالإنترنت وسيتم اعتماده آلياً في السيرفر فور عودة الاتصال.
                    </div>
                </div>
            )}
        </>
    )
}
