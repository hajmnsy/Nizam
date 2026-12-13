/**
 * UTF-8 BOM Excel-Ready CSV Export Utility (Nizam v2)
 * Opens seamlessly in Microsoft Excel with perfect Arabic RTL rendering and zero encoding corruption.
 */

function escapeCsvCell(value: unknown): string {
    if (value === null || value === undefined) return ''
    const str = String(value)
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`
    }
    return str
}

export function downloadExcelCsv(
    filename: string,
    headers: string[],
    rows: Array<Array<string | number | boolean | null | undefined>>
) {
    if (typeof window === 'undefined') return
    const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map(row => row.map(escapeCsvCell).join(','))
    ]
    // UTF-8 BOM (\uFEFF) ensures Excel decodes Arabic UTF-8 cleanly
    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
        type: 'text/csv;charset=utf-8;'
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}
