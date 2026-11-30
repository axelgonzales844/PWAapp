// sw.js
const CACHE_NAME = 'devconnect-shell-v4';
const FIREBASE_PROJECT_ID = 'devconnect-pwa-27599';
const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/posts`;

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
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://cdn.jsdelivr.net/npm/idb@7/build/umd.js'
];

importScripts('https://cdn.jsdelivr.net/npm/idb@7/build/umd.js');

// INSTALACIÓN
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.all(
                STATIC_ASSETS.map(url =>
                    cache.add(url).catch(err => console.warn('[SW] No se cacheó:', url, err))
                )
            ))
            .then(() => self.skipWaiting())
    );
});

// ACTIVACIÓN
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

// FETCH (Cache First solo para recursos estáticos locales/CDN)
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);

    // No interceptar peticiones a Firestore ni SDKs de Google
    if (
        url.hostname.includes('firestore.googleapis.com') ||
        url.hostname.includes('googleapis.com') ||
        url.hostname.includes('gstatic.com')
    ) {
        return;
    }

    event.respondWith(
        caches.match(event.request).then(cachedResponse => {
            return cachedResponse || fetch(event.request);
        })
    );
});

// BACKGROUND SYNC
self.addEventListener('sync', event => {
    console.log('[SW-Sync] Evento sync recibido:', event.tag);
    if (event.tag === 'sync-nuevos-posts') {
        event.waitUntil(sincronizarPostsConFirestore());
    }
});

// Permitiendo también disparo manual desde el botón del Header
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'FORZAR_SYNC') {
        console.log('[SW-Sync] Sincronización manual solicitada desde el Header.');
        event.waitUntil(sincronizarPostsConFirestore());
    }
});

async function sincronizarPostsConFirestore() {
    try {
        const db = await idb.openDB('devconnect-db', 2);
        const postsPendientes = await db.getAll('sync-posts');

        console.log(`[SW-Sync] Encontrados ${postsPendientes.length} post(s) pendientes en sync-posts.`);

        for (const post of postsPendientes) {
            console.log(`[SW-Sync] Enviando post ${post.id} a Firestore...`);

            const payloadFirestore = {
                fields: {
                    autor: { stringValue: post.autor || 'Estudiante DevConnect' },
                    contenido: { stringValue: post.contenido || '' },
                    creadoEn: { timestampValue: post.creadoEnISO || new Date().toISOString() }
                }
            };

            const respuesta = await fetch(FIRESTORE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payloadFirestore)
            });

            if (!respuesta.ok) {
                const detalleError = await respuesta.text();
                throw new Error(`Error HTTP ${respuesta.status}: ${detalleError}`);
            }

            // Eliminar de IndexedDB (sync-posts) una vez confirmado en Firestore
            const tx = db.transaction('sync-posts', 'readwrite');
            await tx.objectStore('sync-posts').delete(post.id);
            await tx.done;

            console.log(`[SW-Sync] Post ${post.id} sincronizado correctamente y eliminado de sync-posts.`);
        }

        // Notificar a las pestañas abiertas para limpiar tarjetas temporales
        const clientes = await self.clients.matchAll({ type: 'window' });
        for (const cliente of clientes) {
            cliente.postMessage({ type: 'SYNC_COMPLETADO' });
        }
    } catch (error) {
        console.error('[SW-Sync] Error durante la sincronización con Firestore:', error);
        throw error; // Permite que el navegador reintente el sync automáticamente
    }
}