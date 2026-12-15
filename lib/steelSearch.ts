/**
 * Progressive Smart Search Engine for Steel & Industrial Catalogs (Nizam v2)
 *
 * Designed for ultra-fast shorthand queries like:
 *   - "م"                 -> all pipes (ماسورة / مواسير / مبسط), NOT matching "مم" or "سم"
 *   - "م 3*6"             -> all 3x6 OR 6x3 pipes (handles *, ×, x, reversed order, Arabic digits ٣*٦)
 *   - "م 3*6 عدنان"       -> brand/spec filter
 *   - "م 3*6 عدنان 0.8"   -> exact decimal thickness match (0.8 / .8 / ٠.٨)
 *   - "ز 5*5 5"           -> زاوية حديد 5×5 سم - 5 مم
 */

export interface SearchableSteelProduct {
    id: number
    sku?: string | null
    name: string
    type?: string | null
    thickness?: number | null
    width?: number | null
    length?: number | null
    quantity: number
    category?: { name?: string | null } | null
}

// Measurement unit words excluded when matching single-letter product type prefixes (e.g. "م", "س")
const UNIT_STOPWORDS = new Set([
    'مم',
    'سم',
    'متر',
    'م',
    'قدم',
    'بوصه',
    'بوصة',
    'طن',
    'كجم',
    'كيلو',
    'قطعه',
    'قطعة',
    'سيخه',
    'ملي',
    'mm',
    'cm'
])

export function normalizeArabicSearchText(input: string): string {
    if (!input) return ''
    let s = input.toLowerCase()
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩'
    const easternDigits = '۰۱۲۳۴۵۶۷۸۹'
    for (let i = 0; i < 10; i++) {
        s = s
            .replace(new RegExp(arabicDigits[i], 'g'), String(i))
            .replace(new RegExp(easternDigits[i], 'g'), String(i))
    }
    // Strip tashkeel & normalize Arabic variants
    s = s
        .replace(/[\u064B-\u065F\u0670]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/(\d)[٫,](\d)/g, '$1.$2')
        .replace(/[×xX✕✖]/g, '*')
    return s.trim()
}

function stripLeadingAl(word: string): string {
    if (word.length > 3 && word.startsWith('ال')) return word.slice(2)
    return word
}

function extractWords(normalizedText: string): string[] {
    return normalizedText
        .split(/[\s\-_()/\\|،,:;]+/)
        .map(w => w.trim())
        .filter(Boolean)
}

function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchDimensionToken(
    normHaystack: string,
    aStr: string,
    bStr: string
): boolean {
    const aNum = parseFloat(aStr)
    const bNum = parseFloat(bStr)
    const pairs: Array<[string, string]> = [
        [aStr, bStr],
        [bStr, aStr]
    ]
    // Also match cm <-> mm scale (e.g. 3*6 matches 30*60 and vice-versa)
    if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum > 0 && bNum > 0) {
        if (aNum < 25 && bNum < 25) {
            const a10 = String(Math.round(aNum * 10))
            const b10 = String(Math.round(bNum * 10))
            pairs.push([a10, b10], [b10, a10])
        } else if (aNum >= 20 && bNum >= 20 && aNum % 10 === 0 && bNum % 10 === 0) {
            const ad10 = String(aNum / 10)
            const bd10 = String(bNum / 10)
            pairs.push([ad10, bd10], [bd10, ad10])
        }
    }

    for (const [x, y] of pairs) {
        const rx = new RegExp(`(?:^|[^\\d.])${escapeRegex(x)}\\s*[*]\\s*${escapeRegex(y)}(?:$|[^\\d.])`)
        if (rx.test(normHaystack)) return true
    }
    return false
}

export function searchSteelProducts<T extends SearchableSteelProduct>(
    products: T[],
    rawQuery: string,
    limit = 20
): T[] {
    const normalizedQuery = normalizeArabicSearchText(rawQuery)
    if (!normalizedQuery) {
        // Default quick view: in-stock items first, sorted cleanly
        return [...products]
            .sort((a, b) => {
                const stockDiff = (b.quantity > 0 ? 1 : 0) - (a.quantity > 0 ? 1 : 0)
                if (stockDiff !== 0) return stockDiff
                return a.name.localeCompare(b.name, 'ar', { numeric: true })
            })
            .slice(0, limit)
    }

    // Normalize spaces around '*' inside dimension pairs like "3 * 6" -> "3*6"
    const compactQuery = normalizedQuery.replace(/(\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)/g, '$1*$2')
    const tokens = compactQuery.split(/\s+/).filter(Boolean)

    const scored: Array<{ product: T; score: number }> = []

    for (const product of products) {
        const normName = normalizeArabicSearchText(product.name || '')
        const normType = normalizeArabicSearchText(product.type || '')
        const normCat = normalizeArabicSearchText(product.category?.name || '')
        const normSku = normalizeArabicSearchText(product.sku || '')
        const thicknessStr = product.thickness !== null && product.thickness !== undefined ? String(product.thickness) : ''
        const fullHaystack = `${normName} ${normType} ${normCat} ${normSku} ${thicknessStr}`

        const nameWords = extractWords(normName)
        const catWords = extractWords(normCat)
        const typeWords = extractWords(normType)
        const nameAndCatMeaningfulWords = [...nameWords, ...catWords].filter(
            w => !UNIT_STOPWORDS.has(w)
        )
        const allMeaningfulWords = [...nameAndCatMeaningfulWords, ...typeWords].filter(
            w => !UNIT_STOPWORDS.has(w)
        )

        let totalScore = 0
        let allMatched = true

        for (const rawTok of tokens) {
            const tok = rawTok.startsWith('.') && /^\.\d+$/.test(rawTok) ? `0${rawTok}` : rawTok

            // 1. Dimension pair token (e.g. 3*6, 4*8, 5*5, 1.5*3)
            const dimMatch = tok.match(/^(\d+(?:\.\d+)?)\*(\d+(?:\.\d+)?)$/)
            if (dimMatch) {
                if (matchDimensionToken(fullHaystack, dimMatch[1], dimMatch[2])) {
                    totalScore += 45
                    continue
                }
                allMatched = false
                break
            }

            // 2. Single-letter Arabic prefix token (e.g. "م" -> ماسورة/مواسير, "ز" -> زاوية/زنك, "ص" -> صاج)
            // Strictly checks product name & category words only (excludes origin tags like "محلي"/"مستورد" & units like "سم"/"مم")
            if (tok.length === 1 && /[\u0600-\u06FF]/.test(tok)) {
                const firstNameWord = nameWords[0] ? stripLeadingAl(nameWords[0]) : ''
                const firstCatWord = catWords[0] ? stripLeadingAl(catWords[0]) : ''

                if (firstNameWord.startsWith(tok)) {
                    totalScore += 100
                    continue
                }
                if (firstCatWord.startsWith(tok)) {
                    totalScore += 80
                    continue
                }
                const anyNameOrCatPrefix = nameAndCatMeaningfulWords.some(w => stripLeadingAl(w).startsWith(tok))
                if (anyNameOrCatPrefix) {
                    totalScore += 60
                    continue
                }
                allMatched = false
                break
            }

            // 3. Pure numeric / decimal token (e.g. "0.8", "1.5", "5", "100")
            if (/^\d+(?:\.\d+)?$/.test(tok)) {
                const tokNum = parseFloat(tok)
                if (
                    product.thickness !== null &&
                    product.thickness !== undefined &&
                    Math.abs(Number(product.thickness) - tokNum) < 0.001
                ) {
                    totalScore += 55
                    continue
                }
                // Match whole number or decimal prefix in text (so "0.8" matches "0.8" or "0.80", not "10.8")
                const numRx = new RegExp(`(?:^|[^\\d.])${escapeRegex(tok)}(?:\\d*|$|[^\\d.])`)
                if (numRx.test(fullHaystack)) {
                    totalScore += 30
                    continue
                }
                allMatched = false
                break
            }

            // 4. General Arabic/Latin word or partial dimension like "3*"
            const partialDim = tok.match(/^(\d+(?:\.\d+)?)\*$/)
            if (partialDim) {
                const rx = new RegExp(`(?:^|[^\\d.])${escapeRegex(partialDim[1])}\\s*[*]|[*]\\s*${escapeRegex(partialDim[1])}(?:$|[^\\d.])`)
                if (rx.test(fullHaystack)) {
                    totalScore += 35
                    continue
                }
                allMatched = false
                break
            }

            const strippedTok = stripLeadingAl(tok)
            if (nameWords.some(w => w.startsWith(tok) || stripLeadingAl(w).startsWith(strippedTok))) {
                totalScore += 50
                continue
            }
            if (allMeaningfulWords.some(w => w.startsWith(tok) || stripLeadingAl(w).startsWith(strippedTok))) {
                totalScore += 38
                continue
            }
            if (fullHaystack.includes(tok)) {
                totalScore += 20
                continue
            }

            allMatched = false
            break
        }

        if (allMatched) {
            // Slight boost for items currently in stock
            if (product.quantity > 0) totalScore += 5
            scored.push({ product, score: totalScore })
        }
    }

    return scored
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score
            return a.product.name.localeCompare(b.product.name, 'ar', { numeric: true })
        })
        .slice(0, limit)
        .map(s => s.product)
}
