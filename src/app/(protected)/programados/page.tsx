"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import BackLink from "@/components/BackLink";
import Spinner from "@/components/ui/Spinner";

interface Programado {
  id: string;
  source: "user" | "autopost"; // de qué cola viene (define cómo se cancela/publica)
  publish_at: string;
  imagen_url: string | null;
  cuenta: string;
  red: string;      // "instagram" | "facebook" | "ambas"
  manual: boolean;  // true = la programaste tú; false = automática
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

function redLabel(red: string): string {
  if (red === "ambas") return "Instagram + Facebook";
  if (red === "facebook") return "Facebook";
  return "Instagram";
}

export default function ProgramadosPage() {
  const [items, setItems] = useState<Programado[] | null>(null);
  const [error, setError] = useState("");
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [publicando, setPublicando] = useState<string | null>(null);

  const cargar = () => {
    // Cola del usuario (user_scheduled_posts) + cola de autopost de Go2 (solo
    // admin; 403 para el resto → se ignora). Se mezclan y ordenan por fecha.
    Promise.all([
      fetch("/api/social/programados").then((r) => (r.ok ? r.json() : { programados: [] })).catch(() => ({ programados: [] })),
      fetch("/api/autopost/programados").then((r) => (r.ok ? r.json() : { programados: [] })).catch(() => ({ programados: [] })),
    ])
      .then(([u, a]) => {
        const user: Programado[] = (u.programados || []).map((p: Programado) => ({ ...p, source: "user" as const }));
        const auto: Programado[] = (a.programados || []).map((p: Programado) => ({ ...p, source: "autopost" as const }));
        setItems([...user, ...auto].sort((x, y) => x.publish_at.localeCompare(y.publish_at)));
      })
      .catch(() => { setItems([]); setError("No se pudo cargar la cola (¿sesión caducada?)."); });
  };

  useEffect(() => { cargar(); }, []);

  const cancelar = async (id: string, source: "user" | "autopost") => {
    setCancelando(id); setError("");
    try {
      const url = source === "user" ? "/api/social/programados" : "/api/autopost/programados";
      const r = await fetch(url, {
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

  const publicarAhora = async (id: string, source: "user" | "autopost") => {
    setPublicando(id); setError("");
    try {
      const r = source === "user"
        ? await fetch("/api/social/programados", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
          })
        : await fetch(`/api/admin/autopost/posts/${id}/publish-now`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.error) throw new Error(d.error || "No se pudo publicar");
      setItems((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al publicar");
    } finally {
      setPublicando(null);
    }
  };

  return (
    <div className="max-w-lg mx-auto">
      <div className="px-5 pt-8 pb-2 flex items-center justify-between">
        <BackLink href="/dashboard">Inicio</BackLink>
      </div>
      <div className="px-5 pb-3">
        <h1 className="text-xl font-bold text-gray-900">Publicaciones programadas</h1>
        <p className="text-sm text-gray-500 mt-0.5">Todo lo que va a salir solo. Puedes publicarlo ya o cancelarlo antes de que se publique.</p>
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
          <p className="text-sm text-gray-500">No hay nada programado.</p>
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
                  <span className="text-[10px] uppercase tracking-wide text-gray-400">{redLabel(p.red)}</span>
                  {!p.manual && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: "#f3f4f6", color: "#6b7280" }}>Automática</span>
                  )}
                </div>
                <p className="text-xs font-semibold text-gray-700 mt-1 capitalize">{fechaLegible(p.publish_at)}</p>
                <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{p.preview || "(sin texto)"}</p>

                {confirmando === p.id ? (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs text-gray-600">¿Seguro?</span>
                    <button onClick={() => cancelar(p.id, p.source)} disabled={cancelando === p.id}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-50" style={{ backgroundColor: "#dc2626" }}>
                      {cancelando === p.id ? "Cancelando…" : "Sí, cancelar"}
                    </button>
                    <button onClick={() => setConfirmando(null)} disabled={cancelando === p.id}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg text-gray-500">No</button>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <button onClick={() => publicarAhora(p.id, p.source)} disabled={publicando === p.id}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-50" style={{ backgroundColor: "#93bf30", color: "#0F0F0F" }}>
                      {publicando === p.id ? "Publicando…" : "Publicar ahora"}
                    </button>
                    <button onClick={() => setConfirmando(p.id)}
                      className="text-xs font-bold" style={{ color: "#dc2626" }}>Cancelar</button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
