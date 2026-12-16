"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import BackLink from "@/components/BackLink";
import Toast, { type ToastState } from "@/components/Toast";
import { limpiarMarkdown, quitarHashtags } from "@/lib/formatText";
import PublicarEnCuenta from "../result/publicar-en-cuenta";
import type { PiezaDiaria } from "@/lib/diaria";

const TIPO_BADGE: Record<string, string> = { instagram: "📸 Instagram", facebook: "👥 Facebook", x: "𝕏 X", linkedin: "💼 LinkedIn", tiktok: "🎵 TikTok" };
const RED_MAP: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", x: "X", linkedin: "LinkedIn", tiktok: "TikTok" };

// Paleta de color del banner (misma que la parrilla de go2.bcn). Naranja = genérico/
// corporativo · Lila = mujer · Verde = naturaleza · Azul = salud · Rosa = diversidad · Rojo = VIH/sida.
const COLORES_UI: { id: string; label: string; dot: string }[] = [
  { id: "dark", label: "Oscuro", dot: "#101010" },
  { id: "light", label: "Claro", dot: "#f7f2e4" },
  { id: "naranja", label: "Naranja", dot: "#F5A61C" },
  { id: "lila", label: "Lila", dot: "#7B4FB7" },
  { id: "verde", label: "Verde", dot: "#357C39" },
  { id: "azul", label: "Azul", dot: "#2B6FB2" },
  { id: "rosa", label: "Rosa", dot: "#B83576" },
  { id: "rojo", label: "Rojo", dot: "#E30613" },
];

function etiquetaDia(fecha: string, cual: "hoy" | "manana"): string {
  const d = new Date(fecha + "T12:00:00");
  const txt = d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  return `${cual === "hoy" ? "Hoy" : "Mañana"} · ${txt}`;
}

function captionDe(p: PiezaDiaria): string {
  const cuerpo = quitarHashtags(limpiarMarkdown(p.contenido.texto || "")).trim();
  const tags = p.contenido.hashtags?.length ? `\n\n${p.contenido.hashtags.join(" ")}` : "";
  return `${cuerpo}${tags}`.trim();
}

function PiezaCard({ pieza, cual, onCambio, setToast }: {
  pieza: PiezaDiaria; cual: "hoy" | "manana";
  onCambio: () => void; setToast: (t: ToastState) => void;
}) {
  const d = pieza.contenido;
  const red = RED_MAP[d.tipo] || "Instagram";
  const [busy, setBusy] = useState<null | "regenerar" | "descartar" | "guardar" | "compartir" | "recolor" | "foto">(null);
  const [editando, setEditando] = useState(false);
  const [fotoMenu, setFotoMenu] = useState(false);
  const [titular, setTitular] = useState(d.titular || "");
  const [texto, setTexto] = useState(d.texto || "");
  const camaraRef = useRef<HTMLInputElement>(null);
  const archivoRef = useRef<HTMLInputElement>(null);

  const marcar = async (estado: "programada" | "publicada") => {
    try {
      await fetch("/api/diaria/marcar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pieza.id, estado }) });
    } catch { /* no bloquea */ }
    onCambio();
  };

  const regenerar = async () => {
    setBusy("regenerar");
    try {
      const res = await fetch("/api/diaria/regenerar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fecha: pieza.fecha }) });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Pieza regenerada", type: "success" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); }
  };

  const descartar = async () => {
    if (!confirm("¿Descartar esta pieza? Se generará otra en su lugar más adelante.")) return;
    setBusy("descartar");
    try {
      const res = await fetch("/api/diaria/descartar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pieza.id }) });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Pieza descartada", type: "info" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); }
  };

  const guardar = async () => {
    setBusy("guardar");
    try {
      const res = await fetch("/api/diaria/editar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pieza.id, titular, texto }) });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setEditando(false);
      setToast({ message: "Guardado", type: "success" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); }
  };

  const compartir = async () => {
    const txt = captionDe(pieza);
    try { await navigator.clipboard?.writeText(txt); } catch { /* no soportado */ }
    if (d.imagen_url && d.tipo !== "tiktok") {
      try {
        setBusy("compartir");
        const resp = await fetch(d.imagen_url);
        const blob = await resp.blob();
        const file = new File([blob], "o2wave.png", { type: blob.type || "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: txt });
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = "o2wave.png"; a.click();
        URL.revokeObjectURL(url);
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
      } finally { setBusy(null); }
    }
    setToast({ message: "Texto copiado. Pega en tu red para publicar.", type: "info" });
  };

  const recolor = async (color: string) => {
    setBusy("recolor");
    try {
      const res = await fetch("/api/diaria/recolor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pieza.id, color }) });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Color aplicado", type: "success" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); }
  };

  const crearIA = async () => {
    setFotoMenu(false);
    setBusy("foto");
    try {
      const res = await fetch("/api/diaria/foto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pieza.id }) });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Foto IA generada", type: "success" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); }
  };

  const subirFoto = async (file: File | null | undefined) => {
    setFotoMenu(false);
    if (!file) return;
    setBusy("foto");
    try {
      const fd = new FormData();
      fd.append("id", pieza.id);
      fd.append("foto", file);
      const res = await fetch("/api/diaria/subir-foto", { method: "POST", body: fd });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Foto añadida", type: "success" });
      onCambio();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setBusy(null); if (camaraRef.current) camaraRef.current.value = ""; if (archivoRef.current) archivoRef.current.value = ""; }
  };

  const badge = pieza.estado === "programada" ? { t: "🗓️ Programada", c: "#1f5a96" }
    : pieza.estado === "publicada" ? { t: "✓ Publicada", c: "#3f6212" } : null;

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <div className="px-4 py-3 flex items-center gap-2 flex-wrap border-b border-gray-100">
        <span className="text-sm font-bold text-gray-900">{etiquetaDia(pieza.fecha, cual)}</span>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-50 text-gray-500 border border-gray-200">{TIPO_BADGE[d.tipo] || d.tipo}</span>
        {badge && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ color: badge.c, backgroundColor: `${badge.c}1a` }}>{badge.t}</span>}
      </div>

      {d.tipo !== "tiktok" && (
        d.imagen_url
          ? <img src={d.imagen_url} alt="" className="w-full object-cover" />
          : <div className="w-full bg-gray-100 flex flex-col items-center justify-center gap-1 text-gray-400 py-6" style={{ minHeight: 96 }}>
              <span className="text-2xl">🖼️</span><span className="text-[11px] font-medium">Sin imagen — usa ↻ Otra para regenerarla</span>
            </div>
      )}

      <div className="p-4">
        <p className="text-xs font-bold" style={{ color: "#f9b23b" }}>{d.tema}</p>

        {editando ? (
          <div className="mt-2 space-y-2">
            <input value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Titular"
              className="w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm font-bold focus:outline-none" />
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} placeholder="Texto"
              className="w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm focus:outline-none" />
            <div className="flex gap-2">
              <button onClick={guardar} disabled={busy === "guardar"} className="px-3 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-50" style={{ backgroundColor: "#f9b23b" }}>{busy === "guardar" ? "Guardando…" : "Guardar"}</button>
              <button onClick={() => { setEditando(false); setTitular(d.titular || ""); setTexto(d.texto || ""); }} className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500">Cancelar</button>
            </div>
          </div>
        ) : (
          <>
            {d.titular && <p className="text-sm font-bold text-gray-900 mt-1">{d.titular}</p>}
            <p className="text-sm text-gray-700 mt-1 leading-relaxed whitespace-pre-wrap">{quitarHashtags(limpiarMarkdown(d.texto || ""))}</p>
            {d.hashtags && d.hashtags.length > 0 && <p className="text-xs mt-2" style={{ color: "#1e40af" }}>{d.hashtags.join(" ")}</p>}
            <div className="flex gap-2 mt-3 flex-wrap">
              <button onClick={() => setEditando(true)} className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95" style={{ borderColor: "#e5e7eb", color: "#374151" }}>✏️ Editar</button>
              <button onClick={regenerar} disabled={busy === "regenerar"} className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95 disabled:opacity-50" style={{ borderColor: "#e5e7eb", color: "#374151" }}>{busy === "regenerar" ? "…" : "↻ Otra"}</button>
              <button onClick={compartir} disabled={busy === "compartir"} className="px-3 py-1.5 rounded-lg text-xs font-bold text-white active:scale-95 disabled:opacity-50" style={{ backgroundColor: "#93bf30" }}>{busy === "compartir" ? "…" : "📤 Compartir"}</button>
              <button onClick={descartar} disabled={busy === "descartar"} className="px-3 py-1.5 rounded-lg text-xs font-bold active:scale-95 disabled:opacity-50" style={{ color: "#ef4444" }}>🗑️ Descartar</button>
            </div>

            {d.tipo !== "tiktok" && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-gray-400 mr-1">Color</span>
                  {COLORES_UI.map((c) => (
                    <button key={c.id} onClick={() => recolor(c.id)} disabled={busy === "recolor"} title={c.label}
                      className="w-6 h-6 rounded-full border-2 active:scale-90 disabled:opacity-50"
                      style={{ backgroundColor: c.dot, borderColor: c.id === "light" ? "#e5e7eb" : "transparent" }} />
                  ))}
                </div>
                <div className="mt-2">
                  <button onClick={() => setFotoMenu((v) => !v)} disabled={busy === "foto"}
                    className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95 disabled:opacity-50"
                    style={{ borderColor: "#e5e7eb", color: "#374151" }}>
                    {busy === "foto" ? "Procesando…" : "📷 Poner foto"}
                  </button>
                  {fotoMenu && busy !== "foto" && (
                    <div className="mt-2 flex gap-2 flex-wrap">
                      <button onClick={() => camaraRef.current?.click()} className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95" style={{ borderColor: "#e5e7eb", color: "#374151" }}>📸 Cámara</button>
                      <button onClick={() => archivoRef.current?.click()} className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95" style={{ borderColor: "#e5e7eb", color: "#374151" }}>🖼️ Archivos</button>
                      <button onClick={crearIA} className="px-3 py-1.5 rounded-lg border-2 text-xs font-bold active:scale-95" style={{ borderColor: "#e5e7eb", color: "#374151" }}>✨ Crear IA</button>
                    </div>
                  )}
                  <p className="text-[11px] text-gray-400 mt-1.5">Por defecto es un banner (más rápido). Para colaboraciones usa una foto <b>real</b> (cámara o archivos), no IA.</p>
                </div>
                <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => subirFoto(e.target.files?.[0])} />
                <input ref={archivoRef} type="file" accept="image/*" className="hidden" onChange={(e) => subirFoto(e.target.files?.[0])} />
              </div>
            )}
          </>
        )}
      </div>

      {/* Publicar ahora / Programar a las 08:00 (misma cuenta conectada). Al tener
          éxito, marca la pieza para que no caduque y refresca. */}
      {!editando && (
        <PublicarEnCuenta
          redSocial={red}
          texto={captionDe(pieza)}
          imagenUrl={d.imagen_url ?? null}
          redirigir={false}
          onPublicado={() => marcar("publicada")}
          onProgramado={() => marcar("programada")}
        />
      )}
    </div>
  );
}

export default function DiariaClient({ hoy, manana, piezasIniciales, activo }: {
  hoy: string; manana: string; piezasIniciales: PiezaDiaria[]; activo: boolean;
}) {
  const router = useRouter();
  const [toast, setToast] = useState<ToastState>(null);
  const [generando, setGenerando] = useState(false);

  const piezaDe = (fecha: string) => piezasIniciales.find((p) => p.fecha === fecha) || null;
  const faltan = !piezaDe(hoy) || !piezaDe(manana);
  const refrescar = () => router.refresh();

  const generar = async () => {
    setGenerando(true);
    try {
      const res = await fetch("/api/diaria/generar", { method: "POST" });
      if (!res.ok) throw new Error((await res.json()).error || "Error");
      setToast({ message: "Piezas listas", type: "success" });
      refrescar();
    } catch (e) { setToast({ message: `Error: ${e instanceof Error ? e.message : "fallo"}`, type: "error" }); }
    finally { setGenerando(false); }
  };

  const slots: { fecha: string; cual: "hoy" | "manana" }[] = [
    { fecha: hoy, cual: "hoy" },
    { fecha: manana, cual: "manana" },
  ];

  return (
    <div className="max-w-lg mx-auto pb-8">
      <Toast toast={toast} onClose={() => setToast(null)} />
      <div className="px-5 pt-8 pb-2 flex items-center justify-between">
        <BackLink href="/dashboard">Inicio</BackLink>
        <Logo size="sm" />
      </div>
      <div className="px-5 pb-4">
        <h1 className="text-xl font-bold text-gray-900">Hoy y mañana</h1>
        <p className="text-sm text-gray-500 mt-0.5">Dos piezas listas cada día. Lo que no uses, se renueva solo.</p>
      </div>

      {!activo && (
        <div className="mx-5 mb-4 rounded-2xl p-4" style={{ backgroundColor: "#fff8ef", border: "1px solid #f9d9a8" }}>
          <p className="text-sm font-bold" style={{ color: "#b9791a" }}>Actívalo para recibirlas solas</p>
          <p className="text-xs text-gray-600 mt-0.5 mb-3">Puedes generarlas a mano ahora, pero si lo activas aparecerán cada mañana sin que hagas nada.</p>
          <Link href="/perfil#pack-semanal" className="inline-block px-4 py-2 rounded-xl font-bold text-white text-xs" style={{ backgroundColor: "#f9b23b" }}>✨ Activar</Link>
        </div>
      )}

      {faltan && (
        <div className="px-5 mb-4">
          <button onClick={generar} disabled={generando}
            className="w-full py-3 rounded-xl font-bold text-white text-sm transition-all active:scale-[0.98] disabled:opacity-60"
            style={{ backgroundColor: "#f9b23b" }}>
            {generando ? "Generando… (puede tardar 1-2 min)" : "✨ Generar hoy y mañana"}
          </button>
        </div>
      )}

      <div className="px-5 space-y-4">
        {slots.map(({ fecha, cual }) => {
          const pieza = piezaDe(fecha);
          if (pieza) return <PiezaCard key={fecha} pieza={pieza} cual={cual} onCambio={refrescar} setToast={setToast} />;
          return (
            <div key={fecha} className="bg-white rounded-2xl shadow-sm p-5 text-center border border-dashed border-gray-200">
              <p className="text-sm font-bold text-gray-700">{etiquetaDia(fecha, cual)}</p>
              <p className="text-xs text-gray-400 mt-1">{generando ? "Generándola…" : "Aún no generada"}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
