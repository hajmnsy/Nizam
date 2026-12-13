const CACHE_NAME = 'nizam-saas-shell-v2';
const API_CACHE_NAME = 'nizam-saas-api-v2';

const STATIC_PRECACHE = [
    '/offline.html',
    '/manifest.json'
];

const OFFLINE_CATALOG_APIS = [
    '/api/products',
    '/api/categories',
    '/api/branches',
    '/api/customers',
    '/api/exchange-rate'
];

// Install Event: Pre-cache minimal offline shell only
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(STATIC_PRECACHE).catch(() => {});
        }).then(() => self.skipWaiting())
    );
});

// Activate Event: Purge ALL legacy caches (jawda-pwa-v1, jawda-api-cache-v1, etc.) immediately
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME && key !== API_CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    // Clear cached catalog APIs immediately on logout/login/switch so tenants NEVER mix caches
    if (
        request.method === 'POST' &&
        (url.pathname === '/api/auth/logout' ||
            url.pathname === '/api/auth/login' ||
            url.pathname === '/api/saas/register' ||
            url.pathname === '/api/super-admin/switch-tenant' ||
            url.pathname === '/api/branches/switch')
    ) {
        event.waitUntil(caches.delete(API_CACHE_NAME));
        return;
    }

    if (request.method !== 'GET' || !url.protocol.startsWith('http')) {
        return;
    }

    // 1. NEVER cache authentication, SaaS billing, Super Admin, Dashboard, Settings, Reports, or sensitive APIs!
    const isOfflineCatalogApi = OFFLINE_CATALOG_APIS.some((prefix) => url.pathname.startsWith(prefix));
    if (url.pathname.startsWith('/api/') && !isOfflineCatalogApi) {
        return;
    }

    // 2. Offline Catalog APIs -> Strictly Network First; purge cache if unauthenticated (401/403)
    if (isOfflineCatalogApi) {
        event.respondWith(
            fetch(request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const responseClone = networkResponse.clone();
                        caches.open(API_CACHE_NAME).then((cache) => cache.put(request, responseClone));
                    } else if (networkResponse && (networkResponse.status === 401 || networkResponse.status === 403)) {
                        caches.delete(API_CACHE_NAME);
                    }
                    return networkResponse;
                })
                .catch(async () => {
                    const cached = await caches.match(request);
                    if (cached) return cached;
                    return new Response(JSON.stringify({ error: 'Offline mode', offline: true }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                })
        );
        return;
    }

    // 3. Static Next.js assets only -> Cache First with background update
    if (
        url.pathname.startsWith('/_next/static/') ||
        url.pathname.match(/\.(png|jpg|jpeg|svg|gif|ico|woff|woff2|ttf|css)$/)
    ) {
        event.respondWith(
            caches.match(request).then((cachedResponse) => {
                if (cachedResponse) {
                    fetch(request)
                        .then((networkResponse) => {
                            if (networkResponse && networkResponse.status === 200) {
                                caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
                            }
                        })
                        .catch(() => {});
                    return cachedResponse;
                }

                return fetch(request)
                    .then((networkResponse) => {
                        if (networkResponse && networkResponse.status === 200) {
                            const responseClone = networkResponse.clone();
                            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
                        }
                        return networkResponse;
                    })
                    .catch(() => new Response('', { status: 408, statusText: 'Offline Asset' }));
            })
        );
        return;
    }

    // 4. HTML document navigations -> Always Network First (offline fallback page only if genuinely offline)
    if (request.mode === 'navigate' || request.destination === 'document') {
        event.respondWith(
            fetch(request).catch(async () => {
                const offlinePage = await caches.match('/offline.html');
                return (
                    offlinePage ||
                    new Response('<h1>أنت تعمل حالياً بدون اتصال بالإنترنت</h1>', {
                        headers: { 'Content-Type': 'text/html; charset=utf-8' }
                    })
                );
            })
        );
    }
});
