export function isSafePublicHttpsUrl(rawUrl: string): { ok: boolean; error?: string } {
    try {
        const u = new URL(rawUrl)
        if (u.protocol !== 'https:') {
            return { ok: false, error: 'يجب أن يبدأ رابط Webhook بـ https:// للأمان' }
        }
        const host = u.hostname.toLowerCase()
        if (
            host === 'localhost' ||
            host === '0.0.0.0' ||
            host === '::1' ||
            host.endsWith('.local') ||
            host.endsWith('.internal') ||
            /^127\./.test(host) ||
            /^10\./.test(host) ||
            /^192\.168\./.test(host) ||
            /^169\.254\./.test(host) ||
            /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
        ) {
            return { ok: false, error: 'لا يُسمح باستخدام عناوين داخلية أو محلية لروابط Webhook' }
        }
        return { ok: true }
    } catch {
        return { ok: false, error: 'صيغة رابط Webhook غير صالحة' }
    }
}
