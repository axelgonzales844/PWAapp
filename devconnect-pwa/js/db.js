// js/db.js
const DB_NAME = 'devconnect-db';
const DB_VERSION = 3; // Versión 3 con almacén de perfil
const STORE_NAME = 'posts';
const SYNC_STORE_NAME = 'sync-posts';
const PROFILE_STORE_NAME = 'perfil';

const dbPromise = idb.openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(SYNC_STORE_NAME)) {
            db.createObjectStore(SYNC_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(PROFILE_STORE_NAME)) {
            db.createObjectStore(PROFILE_STORE_NAME, { keyPath: 'id' });
            console.log('[IndexedDB] Almacén "perfil" creado en v3.');
        }
    }
});

// Posts locales
async function guardarPost(post) {
    const db = await dbPromise;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.objectStore(STORE_NAME).put(post);
    await tx.done;
}

async function obtenerPosts() {
    const db = await dbPromise;
    return await db.getAll(STORE_NAME);
}

async function eliminarPost(id) {
    const db = await dbPromise;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.objectStore(STORE_NAME).delete(id);
    await tx.done;
}

// Cola de sincronización offline
async function guardarPostSincronizacion(post) {
    const db = await dbPromise;
    const tx = db.transaction(SYNC_STORE_NAME, 'readwrite');
    await tx.objectStore(SYNC_STORE_NAME).put(post);
    await tx.done;
}

async function obtenerPostsSincronizacion() {
    const db = await dbPromise;
    return await db.getAll(SYNC_STORE_NAME);
}

async function borrarPostSincronizacion(id) {
    const db = await dbPromise;
    const tx = db.transaction(SYNC_STORE_NAME, 'readwrite');
    await tx.objectStore(SYNC_STORE_NAME).delete(id);
    await tx.done;
}

// Módulo de Perfil (registro único 'usuario_activo')
async function guardarPerfilLocal(datosPerfil) {
    const db = await dbPromise;
    const registro = {
        id: 'usuario_activo',
        ...datosPerfil,
        actualizadoEn: new Date().toISOString()
    };
    const tx = db.transaction(PROFILE_STORE_NAME, 'readwrite');
    await tx.objectStore(PROFILE_STORE_NAME).put(registro);
    await tx.done;
    return registro;
}

async function obtenerPerfilLocal() {
    const db = await dbPromise;
    return await db.get(PROFILE_STORE_NAME, 'usuario_activo');
}