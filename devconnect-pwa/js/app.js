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
}

// Elementos del DOM
const modal = document.getElementById("modal-post");
const btnAbrirModal = document.getElementById("btn-abrir-modal");
const btnCerrarModal = document.getElementById("btn-cerrar-modal");
const btnCancelarModal = document.getElementById("btn-cancelar-modal");
const formulario = document.getElementById("form-post");
const feedContainer = document.getElementById("feed");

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

// Referencia a la colección en Cloud Firestore
const postsRef = collection(db, "posts");
const consultaPosts = query(postsRef, orderBy("creadoEn", "desc"));

// Listener en tiempo real para actualizar #feed sin recargar
onSnapshot(
    consultaPosts,
    (snapshot) => {
        if (!feedContainer) return;
        feedContainer.innerHTML = "";

        if (snapshot.empty) {
            feedContainer.innerHTML =
                '<p class="text-center text-gray-500 py-6">Aún no hay publicaciones en Firestore.</p>';
            return;
        }

        snapshot.forEach((doc) => {
            const data = doc.data();
            const autor = data.autor || "Anónimo";
            const contenido = data.contenido || "";
            const inicial = autor.charAt(0).toUpperCase();
            const horaTexto = data.creadoEn?.toDate
                ? data.creadoEn.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "Enviando...";

            const article = document.createElement("article");
            article.className = "bg-white p-4 rounded-lg shadow mb-4";
            article.innerHTML = `
                <div class="flex items-center mb-3">
                    <div class="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold mr-3">
                        ${inicial}
                    </div>
                    <div>
                        <h2 class="font-bold text-gray-800">${escaparHTML(autor)}</h2>
                        <p class="text-xs text-gray-500">${horaTexto}</p>
                    </div>
                </div>
                <p class="text-gray-700 whitespace-pre-line">${escaparHTML(contenido)}</p>
            `;
            feedContainer.appendChild(article);
        });
    },
    (error) => {
        console.error("Error al escuchar Firestore:", error);
    }
);

// Publicación directa hacia Firestore desde el modal
formulario?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const autorInput = document.getElementById("input-autor");
    const contenidoInput = document.getElementById("input-contenido");
    const btnPublicar = document.getElementById("btn-publicar");

    const autor = autorInput?.value.trim() || "Estudiante DevConnect";
    const contenido = contenidoInput?.value.trim() || "";

    if (!contenido) return;

    try {
        if (btnPublicar) btnPublicar.disabled = true;

        await addDoc(postsRef, {
            autor,
            contenido,
            creadoEn: serverTimestamp()
        });

        if (typeof guardarPost === "function") {
            await guardarPost({
                id: Date.now().toString(),
                autor,
                contenido,
                tiempo: new Date().toLocaleTimeString()
            });
        }

        cerrarModal();
    } catch (error) {
        console.error("Error al guardar en Firestore:", error);
        alert("Error al publicar en Firestore.");
    } finally {
        if (btnPublicar) btnPublicar.disabled = false;
    }
});

function escaparHTML(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
}