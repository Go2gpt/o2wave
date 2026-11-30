"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import BackLink from "@/components/BackLink";
import Spinner from "@/components/ui/Spinner";

interface Programado {
  id: string;
  publish_at: string;
  imagen_url: string | null;
  cuenta: string;
  preview: string;
}

function fechaLegible(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-ES", {
      timeZone: "Europe/Madrid",
      weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
    });
  } catch { return iso; }
}

export default function ProgramadosPage() {
  const [items, setItems] = useState<Programado[] | null>(null);
  const [error, setError] = useState("");
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);

  const cargar = () => {
    fetch("/api/autopost/programados")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("No autorizado"))))
      .then((d) => setItems(d.programados || []))
      .catch(() => { setItems([]); setError("No se pudo cargar la cola (¿sesión caducada?)."); });
  };

  useEffect(() => { cargar(); }, []);

  const cancelar = async (id: string) => {
    setCancelando(id); setError("");
    try {
      const r = await fetch("/api/autopost/programados", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error");
      setItems((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cancelar");
    } finally {
      setCancelando(null); setConfirmando(null);
    }
  };

  return (
    <div className="max-w-lg mx-auto">
      <div className="px-5 pt-8 pb-2 flex items-center justify-between">
        <BackLink href="/dashboard">Inicio</BackLink>
      </div>
      <div className="px-5 pb-3">
        <h1 className="text-xl font-bold text-gray-900">Publicaciones programadas</h1>
        <p className="text-sm text-gray-500 mt-0.5">Lo que saldrá solo a las 08:00. Puedes cancelar cualquiera antes de que se publique.</p>
      </div>

      {error && (
        <div className="mx-5 mb-3 rounded-xl p-3 bg-red-50 border border-red-100">
          <p className="text-xs text-red-600 font-medium">⚠️ {error}</p>
        </div>
      )}

      {items === null ? (
        <div className="min-h-[40vh] flex items-center justify-center"><Spinner /></div>
      ) : items.length === 0 ? (
        <div className="px-5 py-16 text-center">
          <div className="text-4xl mb-2">🗓️</div>
          <p className="text-sm text-gray-500">No tienes nada programado.</p>
          <Link href="/create" className="inline-block mt-3 text-sm font-bold" style={{ color: "#f9b23b" }}>Crear contenido →</Link>
        </div>
      ) : (
        <div className="px-5 space-y-3 pb-8">
          {items.map((p) => (
            <div key={p.id} className="bg-white rounded-2xl p-3 shadow-sm flex gap-3">
              {p.imagen_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.imagen_url} alt="" className="w-16 h-16 rounded-xl object-cover flex-shrink-0 border border-gray-100" />
              ) : (
                <div className="w-16 h-16 rounded-xl flex-shrink-0 flex items-center justify-center text-2xl" style={{ backgroundColor: "#f3f4f6" }}>🖼️</div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: "#eef5ff", color: "#1f5a96" }}>{p.cuenta}</span>
                </div>
                <p className="text-xs font-semibold text-gray-700 mt-1 capitalize">{fechaLegible(p.publish_at)}</p>
                <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{p.preview || "(sin texto)"}</p>

                {confirmando === p.id ? (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs text-gray-600">¿Seguro?</span>
                    <button onClick={() => cancelar(p.id)} disabled={cancelando === p.id}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-50" style={{ backgroundColor: "#dc2626" }}>
                      {cancelando === p.id ? "Cancelando…" : "Sí, cancelar"}
                    </button>
                    <button onClick={() => setConfirmando(null)} disabled={cancelando === p.id}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg text-gray-500">No</button>
                  </div>
                ) : (
                  <button onClick={() => setConfirmando(p.id)}
                    className="mt-2 text-xs font-bold" style={{ color: "#dc2626" }}>Cancelar publicación</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
