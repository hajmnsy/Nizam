const CACHE_NAME = 'jawda-pwa-v2';
const API_CACHE_NAME = 'jawda-api-cache-v2';

const STATIC_PRECACHE = [
    '/offline.html',
    '/manifest.json',
    '/malaysi_logo_square.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(STATIC_PRECACHE).catch(() => {});
        }).then(() => self.skipWaiting())
    );
});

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

    if (request.method !== 'GET' || !url.protocol.startsWith('http')) {
        return;
    }

    // Never cache auth, dashboard, reports, or sensitive API routes
    if (url.pathname.startsWith('/api/')) {
        if (
            url.pathname.startsWith('/api/products') ||
            url.pathname.startsWith('/api/categories') ||
            url.pathname.startsWith('/api/customers')
        ) {
            event.respondWith(
                fetch(request).then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const clone = networkResponse.clone();
                        caches.open(API_CACHE_NAME).then((cache) => cache.put(request, clone));
                    }
                    return networkResponse;
                }).catch(async () => {
                    const cached = await caches.match(request);
                    if (cached) return cached;
                    return new Response(JSON.stringify({ error: 'Offline mode', offline: true }), {
                        status: 503,
                        headers: { 'Content-Type': 'application/json' }
                    });
                })
            );
        }
        return;
    }

    // Hashed Next.js static bundles & assets
    if (url.pathname.startsWith('/_next/static/')) {
        event.respondWith(
            caches.match(request).then((cachedResponse) => {
                if (cachedResponse) return cachedResponse;
                return fetch(request).then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const clone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
                    }
                    return networkResponse;
                });
            })
        );
        return;
    }

    // HTML Navigation -> Network First with offline fallback
    if (request.mode === 'navigate' || request.destination === 'document') {
        event.respondWith(
            fetch(request).catch(async () => {
                const offlinePage = await caches.match('/offline.html');
                if (offlinePage) return offlinePage;
                return new Response('<h1>أنت تعمل حالياً بدون اتصال بالإنترنت</h1>', {
                    headers: { 'Content-Type': 'text/html; charset=utf-8' }
                });
            })
        );
    }
});
