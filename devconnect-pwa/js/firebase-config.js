// js/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
    getFirestore,
    collection,
    addDoc,
    doc,
    setDoc,
    getDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyDlIkmp_4cKSqgQhaxS8mQzeWOf4sgE8Gk",
    authDomain: "devconnect-pwa-27599.firebaseapp.com",
    projectId: "devconnect-pwa-27599",
    storageBucket: "devconnect-pwa-27599.firebasestorage.app",
    messagingSenderId: "233920417945",
    appId: "1:233920417945:web:845cdb109c8d02ccc5a808"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

export {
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
};