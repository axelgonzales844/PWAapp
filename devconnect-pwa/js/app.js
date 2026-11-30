// js/app.js
import {
    db,
    collection,
    addDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp
} from "./firebase-config.js";

console.log("App Shell de DevConnect inicializado correctamente.");

// Registro del Service Worker
if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker
            .register("./sw.js")
            .then((registro) => {
                console.log("¡Éxito! Service Worker registrado correctamente.", registro);
            })
            .catch((error) => {
                console.warn("Error al registrar el Service Worker:", error);
            });
    });

    // Escuchar confirmación desde sw.js cuando termine la sincronización
    navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data?.type === "SYNC_COMPLETADO") {
            console.log("[App] Sincronización completada por el Service Worker.");
            renderizarFeedCompleto();
        }
    });
}

// Referencias del DOM
const modal = document.getElementById("modal-post");
const btnAbrirModal = document.getElementById("btn-abrir-modal");
const btnCerrarModal = document.getElementById("btn-cerrar-modal");
const btnCancelarModal = document.getElementById("btn-cancelar-modal");
const btnSyncHeader = document.getElementById("btn-sync");
const formulario = document.getElementById("form-post");
const feedContainer = document.getElementById("feed");

let postsRemotos = [];

function abrirModal() {
    modal?.classList.remove("hidden");
    modal?.classList.add("flex");
    document.getElementById("input-contenido")?.focus();
}

function cerrarModal() {
    modal?.classList.add("hidden");
    modal?.classList.remove("flex");
    formulario?.reset();
}

btnAbrirModal?.addEventListener("click", abrirModal);
btnCerrarModal?.addEventListener("click", cerrarModal);
btnCancelarModal?.addEventListener("click", cerrarModal);

modal?.addEventListener("click", (e) => {
    if (e.target === modal) cerrarModal();
});

// Botón manual de sincronización en el Header
btnSyncHeader?.addEventListener("click", async () => {
    if (!navigator.onLine) {
        alert("Sigues sin conexión. Desactiva el modo Offline para sincronizar.");
        return;
    }

    if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if ("sync" in reg) {
            await reg.sync.register("sync-nuevos-posts");
        }
        reg.active?.postMessage({ type: "FORZAR_SYNC" });
    }
});

// Sincronizar automáticamente cuando vuelva el evento online del navegador
window.addEventListener("online", async () => {
    console.log("[App] Conexión recuperada. Disparando sincronización...");
    if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if ("sync" in reg) {
            await reg.sync.register("sync-nuevos-posts");
        }
        reg.active?.postMessage({ type: "FORZAR_SYNC" });
    }
});

// Colección 'posts' en Cloud Firestore
const postsRef = collection(db, "posts");
const consultaPosts = query(postsRef, orderBy("creadoEn", "desc"));

// Listener en tiempo real onSnapshot
onSnapshot(
    consultaPosts,
    (snapshot) => {
        postsRemotos = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
            pendiente: false
        }));
        renderizarFeedCompleto();
    },
    (error) => {
        console.warn("[App] Sin conexión a Firestore o error en snapshot:", error.message);
        renderizarFeedCompleto();
    }
);

// Renderiza juntos los posts pendientes de IndexedDB (sync-posts) + los de Firestore
async function renderizarFeedCompleto() {
    if (!feedContainer) return;

    let pendientes = [];
    if (typeof obtenerPostsSincronizacion === "function") {
        const cola = await obtenerPostsSincronizacion();
        pendientes = cola
            .slice()
            .reverse()
            .map((p) => ({
                ...p,
                pendiente: true
            }));
    }

    const todos = [...pendientes, ...postsRemotos];
    feedContainer.innerHTML = "";

    if (todos.length === 0) {
        feedContainer.innerHTML =
            '<p class="text-center text-gray-500 py-6">Aún no hay publicaciones.</p>';
        return;
    }

    todos.forEach((post) => {
        const autor = post.autor || "Anónimo";
        const contenido = post.contenido || "";
        const inicial = autor.charAt(0).toUpperCase();

        let horaTexto = "Enviando...";
        if (post.creadoEn?.toDate) {
            horaTexto = post.creadoEn.toDate().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            });
        } else if (post.horaLocal) {
            horaTexto = post.horaLocal;
        }

        const badgePendiente = post.pendiente
            ? `<span class="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                    <i class="fa-solid fa-clock"></i> Pendiente de red
               </span>`
            : "";

        const article = document.createElement("article");
        article.className = `bg-white p-4 rounded-lg shadow mb-4 ${
            post.pendiente ? "border-l-4 border-amber-500" : ""
        }`;
        article.innerHTML = `
            <div class="flex items-center justify-between mb-3">
                <div class="flex items-center">
                    <div class="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold mr-3">
                        ${inicial}
                    </div>
                    <div>
                        <h2 class="font-bold text-gray-800">${escaparHTML(autor)}</h2>
                        <p class="text-xs text-gray-500">${horaTexto}</p>
                    </div>
                </div>
                ${badgePendiente}
            </div>
            <p class="text-gray-700 whitespace-pre-line">${escaparHTML(contenido)}</p>
        `;
        feedContainer.appendChild(article);
    });
}

// Envío del formulario (Online directo a Firestore / Offline a sync-posts + Background Sync)
formulario?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const autorInput = document.getElementById("input-autor");
    const contenidoInput = document.getElementById("input-contenido");
    const btnPublicar = document.getElementById("btn-publicar");

    const autor = autorInput?.value.trim() || "Estudiante DevConnect";
    const contenido = contenidoInput?.value.trim() || "";

    if (!contenido) return;

    if (btnPublicar) btnPublicar.disabled = true;

    try {
        if (!navigator.onLine) {
            await encolarPostOffline(autor, contenido);
            cerrarModal();
            return;
        }

        await addDoc(postsRef, {
            autor,
            contenido,
            creadoEn: serverTimestamp()
        });

        cerrarModal();
    } catch (error) {
        console.warn("[App] Falló envío directo, guardando en cola offline:", error);
        await encolarPostOffline(autor, contenido);
        cerrarModal();
    } finally {
        if (btnPublicar) btnPublicar.disabled = false;
    }
});

async function encolarPostOffline(autor, contenido) {
    const ahora = new Date();
    const postOffline = {
        id: Date.now().toString(),
        autor,
        contenido,
        creadoEnISO: ahora.toISOString(),
        horaLocal: ahora.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    if (typeof guardarPostSincronizacion === "function") {
        await guardarPostSincronizacion(postOffline);
    }

    await renderizarFeedCompleto();

    if ("serviceWorker" in navigator) {
        try {
            const registration = await navigator.serviceWorker.ready;
            if ("sync" in registration) {
                await registration.sync.register("sync-nuevos-posts");
                console.log("[App] Tarea Background Sync 'sync-nuevos-posts' registrada.");
            }
        } catch (err) {
            console.warn("[App] No se pudo registrar SyncManager:", err);
        }
    }
}

function escaparHTML(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
}