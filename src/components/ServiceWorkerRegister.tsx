"use client";

import { useEffect } from "react";

/**
 * Registra el service worker (/sw.js) para que o2Wave sea una PWA instalable.
 * Es un componente invisible: solo corre el registro en el cliente.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* si falla, la app sigue funcionando como web normal */
    });
  }, []);
  return null;
}
