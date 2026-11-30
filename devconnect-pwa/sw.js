// sw.js
const CACHE_NAME = 'devconnect-shell-v2';

// 2. Listamos todos los recursos estáticos esenciales que forman el App Shell
const STATIC_ASSETS = [
    './',
    './index.html',
    './css/style.css',
    './js/app.js',
    './js/firebase-config.js',
    './js/db.js',
    './manifest.json',
    './images/templo(192x192).png',
    './images/templo(512x512).png',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'

];

// FASE DE INSTALACIÓN: Guardando recursos estáticos
self.addEventListener('install', event => {
    console.log('SW: Guardando recursos estáticos...');
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.all(
                STATIC_ASSETS.map(url => cache.add(url).catch(err => console.warn('No se cacheó:', url, err)))
            ))
            .then(() => self.skipWaiting())
    );
});

// FASE DE ACTIVACIÓN
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(
            keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
        )).then(() => self.clients.claim())
    );
});

// FASE FETCH: Estrategia Cache First
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);

    // Dejar pasar libremente peticiones de Firestore / Google
    if (url.hostname.includes('firestore.googleapis.com') || url.hostname.includes('googleapis.com')) {
        return;
    }

    event.respondWith(
        caches.match(event.request).then(cachedResponse => {
            return cachedResponse || fetch(event.request);
        })
    );
});

importScripts('https://cdn.jsdelivr.net/npm/idb@7/build/umd.js');

self.addEventListener('sync', event => {
    if (event.tag === 'sync-nuevos-posts') {
        event.waitUntil(enviarPostsEncolados());
    }
});

async function enviarPostsEncolados() {
    const db = await idb.openDB('devconnect-db', 2);
    const postsPendientes = await db.getAll('sync-posts');

    for (const post of postsPendientes) {
        const tx = db.transaction('sync-posts', 'readwrite');
        await tx.objectStore('sync-posts').delete(post.id);
        await tx.done;
    }
}