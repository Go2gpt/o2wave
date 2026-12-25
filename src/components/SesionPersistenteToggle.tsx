"use client";

import { useEffect, useState } from "react";
import { SESION_PERSISTENTE_KEY, SESION_PERSISTENTE_EVENT } from "./IdleLogout";

/**
 * Interruptor (solo se renderiza para admins) para mantener la sesión abierta
 * en ESTE dispositivo, desactivando el cierre por inactividad. La preferencia
 * vive en localStorage; al cambiarla avisamos a IdleLogout con un evento propio.
 */
export default function SesionPersistenteToggle() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    try { setOn(localStorage.getItem(SESION_PERSISTENTE_KEY) === "1"); } catch {}
  }, []);

  const toggle = () => {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(SESION_PERSISTENTE_KEY, next ? "1" : "0"); } catch {}
    window.dispatchEvent(new Event(SESION_PERSISTENTE_EVENT));
  };

  return (
    <div className="mt-2 rounded-2xl p-3.5 flex items-center gap-3 bg-white shadow-sm" style={{ border: "1px solid #e5e7eb" }}>
      <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: "#eef5ff" }}>
        {on ? "🔓" : "🔒"}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-gray-900">Mantener la sesión abierta</p>
        <p className="text-xs text-gray-500">
          {on ? "Activado en este dispositivo · no se cerrará por inactividad" : "Solo este dispositivo · evita el cierre por inactividad"}
        </p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label="Mantener la sesión abierta en este dispositivo"
        onClick={toggle}
        className="relative w-12 h-7 rounded-full transition-colors flex-shrink-0"
        style={{ backgroundColor: on ? "#93bf30" : "#d1d5db" }}>
        <span className="absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform"
          style={{ transform: on ? "translateX(20px)" : "translateX(0)" }} />
      </button>
    </div>
  );
}
