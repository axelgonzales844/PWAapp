// js/app.js
import {
    db,
    collection,
    addDoc,
    doc,
    setDoc,
    getDoc,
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

// REFERENCIAS DEL DOM Y ESTADO GLOBAL
const feedContainer = document.getElementById("feed");

// Modal Nueva Publicación
const modalPost = document.getElementById("modal-post");
const btnAbrirModal = document.getElementById("btn-abrir-modal");
const btnCerrarModal = document.getElementById("btn-cerrar-modal");
const btnCancelarModal = document.getElementById("btn-cancelar-modal");
const formularioPost = document.getElementById("form-post");

// Módulo 1: Recargar
const btnRecargar = document.getElementById("btn-recargar");
const iconRecargar = document.getElementById("icon-recargar");

// Módulo 2: Búsqueda reactiva
const navInicio = document.getElementById("nav-inicio");
const navBuscar = document.getElementById("nav-buscar");
const barraBusqueda = document.getElementById("barra-busqueda");
const inputBusqueda = document.getElementById("input-busqueda");
const btnLimpiarBusqueda = document.getElementById("btn-limpiar-busqueda");

// Módulo 3: Perfil
const navPerfil = document.getElementById("nav-perfil");
const modalPerfil = document.getElementById("modal-perfil");
const btnCerrarPerfil = document.getElementById("btn-cerrar-perfil");
const btnCancelarPerfil = document.getElementById("btn-cancelar-perfil");
const formularioPerfil = document.getElementById("form-perfil");
const badgeUsuarioHeader = document.getElementById("badge-usuario-header");

let postsRemotos = [];
let terminoBusqueda = "";
let unsubscribePosts = null;

// MÓDULO 1: RECARGAR (Animación del ícono + refresco del feed y sync)
async function ejecutarRecarga() {
    if (iconRecargar) {
        iconRecargar.classList.add("fa-spin");
    }

    try {
        // Disparar sincronización pendiente si hay red
        if (navigator.onLine && "serviceWorker" in navigator) {
            const reg = await navigator.serviceWorker.ready;
            if ("sync" in reg) {
                await reg.sync.register("sync-nuevos-posts").catch(() => {});
            }
            reg.active?.postMessage({ type: "FORZAR_SYNC" });
        }

        // Reiniciar suscripción a Firestore y volver a pintar el feed
        iniciarListenerPosts();
        await renderizarFeedCompleto();
    } finally {
        setTimeout(() => {
            iconRecargar?.classList.remove("fa-spin");
        }, 700);
    }
}

btnRecargar?.addEventListener("click", ejecutarRecarga);

// MÓDULO 2: BÚSQUEDA REACTIVA (Filtrado en vivo al escribir)
navBuscar?.addEventListener("click", () => {
    barraBusqueda?.classList.toggle("hidden");
    if (!barraBusqueda?.classList.contains("hidden")) {
        inputBusqueda?.focus();
    } else {
        terminoBusqueda = "";
        if (inputBusqueda) inputBusqueda.value = "";
        renderizarFeedCompleto();
    }
});

navInicio?.addEventListener("click", () => {
    barraBusqueda?.classList.add("hidden");
    terminoBusqueda = "";
    if (inputBusqueda) inputBusqueda.value = "";
    renderizarFeedCompleto();
});

inputBusqueda?.addEventListener("input", (e) => {
    terminoBusqueda = e.target.value.trim().toLowerCase();
    renderizarFeedCompleto();
});

btnLimpiarBusqueda?.addEventListener("click", () => {
    terminoBusqueda = "";
    if (inputBusqueda) {
        inputBusqueda.value = "";
        inputBusqueda.focus();
    }
    renderizarFeedCompleto();
});

// MÓDULO 3: PERFIL (IndexedDB 'perfil/usuario_activo' + Firestore 'perfiles')
async function cargarPerfilAlIniciar() {
    let perfil = null;

    if (typeof obtenerPerfilLocal === "function") {
        perfil = await obtenerPerfilLocal();
    }

    // Si no está en IndexedDB pero hay red, intentamos traerlo de Firestore
    if (!perfil && navigator.onLine) {
        try {
            const snap = await getDoc(doc(db, "perfiles", "usuario_activo"));
            if (snap.exists() && typeof guardarPerfilLocal === "function") {
                perfil = await guardarPerfilLocal(snap.data());
            }
        } catch (err) {
            console.warn("[Perfil] No se pudo consultar perfil remoto:", err.message);
        }
    }

    if (perfil) {
        aplicarPerfilEnInterfaz(perfil);
    }
}

function aplicarPerfilEnInterfaz(perfil) {
    const nombreInput = document.getElementById("perfil-nombre");
    const rolInput = document.getElementById("perfil-rol");
    const bioInput = document.getElementById("perfil-bio");
    const autorPostInput = document.getElementById("input-autor");

    if (nombreInput && perfil.nombre) nombreInput.value = perfil.nombre;
    if (rolInput && perfil.rol) rolInput.value = perfil.rol;
    if (bioInput && perfil.bio) bioInput.value = perfil.bio;
    if (autorPostInput && perfil.nombre) autorPostInput.value = perfil.nombre;
    if (badgeUsuarioHeader && perfil.nombre) {
        badgeUsuarioHeader.textContent = perfil.nombre;
    }
}

function abrirModalPerfil() {
    modalPerfil?.classList.remove("hidden");
    modalPerfil?.classList.add("flex");
}

function cerrarModalPerfil() {
    modalPerfil?.classList.add("hidden");
    modalPerfil?.classList.remove("flex");
}

navPerfil?.addEventListener("click", abrirModalPerfil);
btnCerrarPerfil?.addEventListener("click", cerrarModalPerfil);
btnCancelarPerfil?.addEventListener("click", cerrarModalPerfil);

modalPerfil?.addEventListener("click", (e) => {
    if (e.target === modalPerfil) cerrarModalPerfil();
});

formularioPerfil?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const nombre = document.getElementById("perfil-nombre")?.value.trim() || "";
    const rol = document.getElementById("perfil-rol")?.value.trim() || "";
    const bio = document.getElementById("perfil-bio")?.value.trim() || "";
    const btnGuardar = document.getElementById("btn-guardar-perfil");

    if (!nombre) return;

    if (btnGuardar) btnGuardar.disabled = true;

    try {
        const datosPerfil = { nombre, rol, bio };

        // 1. Guardar en IndexedDB (almacén 'perfil', keyPath id: 'usuario_activo')
        if (typeof guardarPerfilLocal === "function") {
            await guardarPerfilLocal(datosPerfil);
        }

        // 2. Sincronizar documento en Cloud Firestore: colección 'perfiles' -> 'usuario_activo'
        await setDoc(
            doc(db, "perfiles", "usuario_activo"),
            {
                ...datosPerfil,
                actualizadoEn: serverTimestamp()
            },
            { merge: true }
        );

        aplicarPerfilEnInterfaz(datosPerfil);
        cerrarModalPerfil();
    } catch (error) {
        console.error("[Perfil] Error al guardar perfil:", error);
        alert("El perfil se guardó localmente, pero hubo un problema al sincronizar con Firestore.");
    } finally {
        if (btnGuardar) btnGuardar.disabled = false;
    }
});

// PUBLICACIONES (Modal + Firestore onSnapshot + Cola Offline)
function abrirModalPost() {
    modalPost?.classList.remove("hidden");
    modalPost?.classList.add("flex");
    document.getElementById("input-contenido")?.focus();
}

function cerrarModalPost() {
    modalPost?.classList.add("hidden");
    modalPost?.classList.remove("flex");
    const textarea = document.getElementById("input-contenido");
    if (textarea) textarea.value = "";
}

btnAbrirModal?.addEventListener("click", abrirModalPost);
btnCerrarModal?.addEventListener("click", cerrarModalPost);
btnCancelarModal?.addEventListener("click", cerrarModalPost);

modalPost?.addEventListener("click", (e) => {
    if (e.target === modalPost) cerrarModalPost();
});

const postsRef = collection(db, "posts");

function iniciarListenerPosts() {
    if (typeof unsubscribePosts === "function") {
        unsubscribePosts();
    }

    const consultaPosts = query(postsRef, orderBy("creadoEn", "desc"));
    unsubscribePosts = onSnapshot(
        consultaPosts,
        (snapshot) => {
            postsRemotos = snapshot.docs.map((documento) => ({
                id: documento.id,
                ...documento.data(),
                pendiente: false
            }));
            renderizarFeedCompleto();
        },
        (error) => {
            console.warn("[App] Sin conexión a Firestore o error en snapshot:", error.message);
            renderizarFeedCompleto();
        }
    );
}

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

    // Aplicar filtro reactivo en vivo
    const filtrados = terminoBusqueda
        ? todos.filter((post) => {
              const autor = (post.autor || "").toLowerCase();
              const contenido = (post.contenido || "").toLowerCase();
              return autor.includes(terminoBusqueda) || contenido.includes(terminoBusqueda);
          })
        : todos;

    feedContainer.innerHTML = "";

    if (filtrados.length === 0) {
        const mensaje = terminoBusqueda
            ? `No se encontraron publicaciones para "${escaparHTML(terminoBusqueda)}".`
            : "Aún no hay publicaciones.";
        feedContainer.innerHTML = `<p class="text-center text-gray-500 py-6">${mensaje}</p>`;
        return;
    }

    filtrados.forEach((post) => {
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

formularioPost?.addEventListener("submit", async (e) => {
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
            cerrarModalPost();
            return;
        }

        await addDoc(postsRef, {
            autor,
            contenido,
            creadoEn: serverTimestamp()
        });

        cerrarModalPost();
    } catch (error) {
        console.warn("[App] Falló envío directo, guardando en cola offline:", error);
        await encolarPostOffline(autor, contenido);
        cerrarModalPost();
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

window.addEventListener("online", async () => {
    if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if ("sync" in reg) {
            await reg.sync.register("sync-nuevos-posts").catch(() => {});
        }
        reg.active?.postMessage({ type: "FORZAR_SYNC" });
    }
});

function escaparHTML(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
}

// Inicialización al cargar la app
document.addEventListener("DOMContentLoaded", async () => {
    await cargarPerfilAlIniciar();
    iniciarListenerPosts();
});