"use client";

import { useState, useRef } from "react";
import type { AnguloAnuncio, ObjetivoAnuncio, RecomendacionAnuncio, VarianteAnuncio, PublicoSugerido, PresupuestoSugerido } from "@/lib/anuncios";

/**
 * Pantalla del modo anuncio. Principio: la app RECOMIENDA, el cliente DECIDE y
 * siempre queda claro quién tocó qué → cada campo muestra "Recomendado por o2Wave"
 * o "Editado por ti" con botón para volver a lo recomendado.
 */

const PERFILES: { id: AnguloAnuncio; titulo: string; desc: string }[] = [
  { id: "generico", titulo: "Genérico", desc: "Para cualquiera que lleve sus redes" },
  { id: "ong", titulo: "ONG", desc: "Entidades del tercer sector" },
  { id: "autonomo", titulo: "Autónomo / empresa", desc: "Tu negocio, sin perder horas" },
  { id: "creador", titulo: "Creador", desc: "Particulares que quieren crecer" },
];

const OBJETIVOS: { id: ObjetivoAnuncio; label: string }[] = [
  { id: "trafico", label: "Clics a la web" },
  { id: "registros", label: "Registros" },
  { id: "alcance", label: "Alcance" },
];

const VERDE = "#93bf30";
const NARANJA = "#F5A61C";

type CampoVar = keyof Pick<VarianteAnuncio, "titular" | "subtitulo" | "cta" | "titular_meta" | "copy_primario">;
const CAMPOS_IMAGEN = ["titular", "subtitulo", "cta"] as const;

interface EstadoVariante {
  original: VarianteAnuncio;
  actual: VarianteAnuncio;
  /** Lo que lleva pintado la imagen ahora mismo (para saber si hay que regenerarla). */
  pintado: Pick<VarianteAnuncio, "titular" | "subtitulo" | "cta">;
  imagen: string;
  imagen916?: string;
  ocupado?: boolean;
  /** El creativo es la foto propia del cliente (no un banner tipográfico). */
  esFoto?: boolean;
}

function Etiqueta({ editado, onReset }: { editado: boolean; onReset: () => void }) {
  if (!editado) {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "#eef6dc", color: "#3b6d11" }}>
        Recomendado por o2Wave
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "#fdf0d8", color: "#8a5a00" }}>
        Editado por ti
      </span>
      <button type="button" onClick={onReset} className="text-[10px] font-semibold underline text-gray-500">
        Volver a lo recomendado
      </button>
    </span>
  );
}

function Campo({
  label, valor, original, max, multilinea, onChange,
}: {
  label: string; valor: string; original: string; max?: number; multilinea?: boolean; onChange: (v: string) => void;
}) {
  const editado = valor !== original;
  const largo = valor.length;
  const pasado = max != null && largo > max;
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
        <label className="text-xs font-semibold text-gray-700">{label}</label>
        <Etiqueta editado={editado} onReset={() => onChange(original)} />
      </div>
      {multilinea ? (
        <textarea
          value={valor} rows={3} onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-900 bg-white"
        />
      ) : (
        <input
          value={valor} onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-900 bg-white"
        />
      )}
      {max != null && (
        <p className={`text-[10px] mt-0.5 text-right ${pasado ? "text-red-600 font-bold" : "text-gray-400"}`}>
          {largo}/{max}{pasado ? " · Meta lo cortará en el móvil" : ""}
        </p>
      )}
    </div>
  );
}

async function descargar(url: string, nombre: string) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const obj = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = obj; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(obj), 2000);
  } catch {
    window.open(url, "_blank");
  }
}

type LanzFase = "creando" | "confirmar" | "activando" | "activo" | "error";
interface Borrador { campaignId: string; adsetId: string; creativeId: string; adId: string; adsManagerUrl: string }
interface ResumenLanz { importeEur: number; dias: number; eurDia: number; paises: string[]; edad: string }
interface LanzEstado { fase: LanzFase; borrador?: Borrador; resumen?: ResumenLanz; error?: string }

export default function AnunciosCliente({ esAdmin = false }: { esAdmin?: boolean }) {
  const [perfil, setPerfil] = useState<AnguloAnuncio | null>(null);
  const [objetivo, setObjetivo] = useState<ObjetivoAnuncio>("trafico");
  const [contexto, setContexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rec, setRec] = useState<RecomendacionAnuncio | null>(null);
  const [vars, setVars] = useState<EstadoVariante[]>([]);
  const [publico, setPublico] = useState<PublicoSugerido | null>(null);
  const [presupuesto, setPresupuesto] = useState<PresupuestoSugerido | null>(null);
  const [copiado, setCopiado] = useState<number | null>(null);
  // Lanzamiento automático en Meta (solo admin). Estado por variante.
  const [lanz, setLanz] = useState<Record<number, LanzEstado>>({});
  // Foto propia opcional: si la sube, la IA la observa y los textos van acordes, y
  // el creativo del anuncio es la foto (no el banner tipográfico).
  const [foto, setFoto] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [fotoError, setFotoError] = useState("");
  const fotoInputRef = useRef<HTMLInputElement>(null);

  function elegirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFotoError("");
    const okMime = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(file.type);
    const okExt = /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    if (!okMime && !okExt) { setFotoError("Usa una imagen JPG, PNG, WEBP o HEIC."); return; }
    if (file.size > 10 * 1024 * 1024) { setFotoError("La foto supera el límite de 10 MB."); return; }
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFoto(file);
    setFotoPreview(URL.createObjectURL(file));
  }
  function quitarFoto() {
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFoto(null); setFotoPreview(null); setFotoError("");
  }

  async function generar() {
    if (!perfil) return;
    setCargando(true); setError(null); setLanz({});
    try {
      let res: Response;
      if (foto) {
        // Multipart: mandamos la foto + el resto en payload. La IA la observa.
        const fd = new FormData();
        fd.append("payload", JSON.stringify({ accion: "recomendar", angulo: perfil, objetivo, contexto }));
        fd.append("imagen", foto);
        res = await fetch("/api/anuncios", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/anuncios", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accion: "recomendar", angulo: perfil, objetivo, contexto }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar el anuncio");
      const r = data.recomendacion as RecomendacionAnuncio;
      const esFoto = data.esFoto === true;
      setRec(r);
      setPublico({ ...r.publico, intereses: [...r.publico.intereses] });
      setPresupuesto({ ...r.presupuesto });
      setVars(r.variantes.map((v, i) => ({
        original: v, actual: { ...v },
        pintado: { titular: v.titular, subtitulo: v.subtitulo, cta: v.cta },
        imagen: (data.creativos as string[])[i],
        esFoto,
      })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }

  function editar(i: number, campo: CampoVar, valor: string) {
    setVars((prev) => prev.map((v, j) => (j === i ? { ...v, actual: { ...v.actual, [campo]: valor } } : v)));
  }

  function imagenDesfasada(v: EstadoVariante) {
    // Con foto propia, editar el texto no cambia la imagen (es la foto del cliente).
    if (v.esFoto) return false;
    return CAMPOS_IMAGEN.some((c) => v.actual[c] !== v.pintado[c]);
  }

  async function renderizar(i: number, formato: "4:5" | "9:16"): Promise<string | null> {
    if (!perfil) return null;
    const v = vars[i];
    setVars((prev) => prev.map((x, j) => (j === i ? { ...x, ocupado: true } : x)));
    try {
      const res = await fetch("/api/anuncios", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: "creativo", angulo: perfil, formato,
          variante: { titular: v.actual.titular, subtitulo: v.actual.subtitulo, cta: v.actual.cta },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar la imagen");
      const url = data.imagenUrl as string;
      const pintado = { titular: v.actual.titular, subtitulo: v.actual.subtitulo, cta: v.actual.cta };
      setVars((prev) => prev.map((x, j) => {
        if (j !== i) return x;
        // Si cambió el texto, la versión 9:16 anterior ya no vale.
        return formato === "4:5"
          ? { ...x, imagen: url, pintado, imagen916: undefined, ocupado: false }
          : { ...x, imagen916: url, ocupado: false };
      }));
      return url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setVars((prev) => prev.map((x, j) => (j === i ? { ...x, ocupado: false } : x)));
      return null;
    }
  }

  async function descargarFormato(i: number, formato: "4:5" | "9:16") {
    let v = vars[i];
    let url4x5 = v.imagen;
    if (imagenDesfasada(v)) {
      const u = await renderizar(i, "4:5");
      if (!u) return;
      url4x5 = u;
      v = { ...v, imagen916: undefined };
    }
    if (formato === "4:5") return descargar(url4x5, `anuncio-o2wave-v${i + 1}-feed.png`);
    const u916 = v.imagen916 ?? (await renderizar(i, "9:16"));
    if (u916) await descargar(u916, `anuncio-o2wave-v${i + 1}-stories.png`);
  }

  // --- Lanzamiento automático en Meta (solo admin) ---
  // 1) Crea el borrador en Meta SIEMPRE en pausa (no gasta). Devuelve ids + importe.
  async function lanzar(i: number) {
    if (!perfil || !publico || !presupuesto || !rec) return;
    const a = vars[i].actual;
    setLanz((p) => ({ ...p, [i]: { fase: "creando" } }));
    try {
      const res = await fetch("/api/anuncios/lanzar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          angulo: perfil, objetivo, formato: "4:5", color: rec.color, destino: rec.destino,
          variante: { titular: a.titular, subtitulo: a.subtitulo, cta: a.cta, copy_primario: a.copy_primario, titular_meta: a.titular_meta },
          publico, presupuesto,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo crear el borrador");
      setLanz((p) => ({ ...p, [i]: { fase: "confirmar", borrador: data.borrador, resumen: data.resumen } }));
    } catch (e) {
      setLanz((p) => ({ ...p, [i]: { fase: "error", error: e instanceof Error ? e.message : "Error" } }));
    }
  }

  // 2) Tras confirmar el importe, activa el borrador (aquí SÍ puede empezar a gastar).
  async function confirmarActivar(i: number) {
    const L = lanz[i];
    if (!L?.borrador || !L.resumen) return;
    setLanz((p) => ({ ...p, [i]: { ...L, fase: "activando", error: undefined } }));
    try {
      const res = await fetch("/api/anuncios/activar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: L.borrador.campaignId, adsetId: L.borrador.adsetId, adId: L.borrador.adId,
          confirmarImporte: true, importeEur: L.resumen.importeEur,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo activar");
      setLanz((p) => ({ ...p, [i]: { ...L, fase: "activo" } }));
    } catch (e) {
      setLanz((p) => ({ ...p, [i]: { ...L, fase: "confirmar", error: e instanceof Error ? e.message : "Error" } }));
    }
  }

  // Cerrar el panel sin activar: el borrador queda en Meta EN PAUSA (no gasta).
  function cancelarLanzamiento(i: number) {
    setLanz((p) => { const n = { ...p }; delete n[i]; return n; });
  }

  // Freno de emergencia: pausa la campaña activa.
  async function pausar(i: number) {
    const L = lanz[i];
    if (!L?.borrador) return;
    try {
      const res = await fetch("/api/anuncios/pausar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: L.borrador.campaignId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo pausar");
      setLanz((p) => { const n = { ...p }; delete n[i]; return n; });
    } catch (e) {
      setLanz((p) => ({ ...p, [i]: { ...L, error: e instanceof Error ? e.message : "Error" } }));
    }
  }

  async function copiarCopy(i: number) {
    const v = vars[i].actual;
    const texto = [
      `Texto principal: ${v.copy_primario}`,
      `Titular: ${v.titular_meta}`,
      `Botón: ${v.cta}`,
      `Destino: https://${rec?.destino ?? "o2wave.app"}`,
    ].join("\n");
    await navigator.clipboard.writeText(texto);
    setCopiado(i);
    setTimeout(() => setCopiado(null), 2000);
  }

  return (
    <div className="px-5 pb-10">
      {/* 1. Perfil */}
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">1 · ¿A quién le hablas?</p>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {PERFILES.map((p) => {
          const activo = perfil === p.id;
          return (
            <button
              key={p.id} type="button" onClick={() => setPerfil(p.id)}
              className="text-left rounded-2xl p-3 bg-white shadow-sm border-2 transition"
              style={{ borderColor: activo ? NARANJA : "transparent" }}
            >
              <p className="text-sm font-bold text-gray-900">{p.titulo}</p>
              <p className="text-[11px] text-gray-500 leading-tight mt-0.5">{p.desc}</p>
            </button>
          );
        })}
      </div>

      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">2 · Objetivo</p>
      <div className="flex gap-2 mb-4 flex-wrap">
        {OBJETIVOS.map((o) => (
          <button
            key={o.id} type="button" onClick={() => setObjetivo(o.id)}
            className="text-xs font-semibold rounded-full px-3 py-1.5 border"
            style={objetivo === o.id ? { background: "#101010", color: "#fff", borderColor: "#101010" } : { background: "#fff", color: "#374151", borderColor: "#e5e7eb" }}
          >
            {o.label}
          </button>
        ))}
      </div>

      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">3 · Contexto (opcional)</label>
      <textarea
        value={contexto} onChange={(e) => setContexto(e.target.value.slice(0, 400))} rows={2}
        placeholder="Tu entidad, tu causa o tu oferta, para personalizarlo"
        className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white text-gray-900 mb-4"
      />

      {/* Foto propia (opcional): la IA la observa y escribe los textos acordes. */}
      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Tu foto (opcional)</label>
      <p className="text-xs text-gray-500 mb-2 leading-snug">Sube tu propia imagen y la IA escribirá el titular y los textos <b>acordes a lo que se ve</b> en ella. Si no subes ninguna, generamos un creativo de marca tipográfico.</p>
      {foto && fotoPreview ? (
        <div className="flex items-center gap-3 mb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoPreview} alt="Tu foto" className="w-20 h-20 rounded-xl object-cover border-2" style={{ borderColor: NARANJA }} />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-gray-700 truncate">{foto.name}</p>
            <button type="button" onClick={quitarFoto} className="text-sm font-bold" style={{ color: "#dc2743" }}>Quitar</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => fotoInputRef.current?.click()} className="w-full mb-4 rounded-xl border-2 border-dashed py-3 text-sm font-bold" style={{ borderColor: NARANJA, color: "#8a5a00" }}>
          📷 Subir mi foto
        </button>
      )}
      {fotoError && <p className="text-xs text-red-600 font-medium mb-3">⚠️ {fotoError}</p>}
      <input ref={fotoInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={elegirFoto} className="hidden" />

      <button
        type="button" onClick={generar} disabled={!perfil || cargando}
        className="w-full rounded-2xl py-3 font-bold text-sm disabled:opacity-50"
        style={{ background: NARANJA, color: "#101010" }}
      >
        {cargando ? "Preparando tu anuncio…" : rec ? "Volver a generar" : "Preparar anuncio"}
      </button>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}

      {rec && publico && presupuesto && (
        <div className="mt-6">
          <div className="rounded-2xl p-3 mb-5 text-xs leading-snug" style={{ background: "#fdf6e7", color: "#6b4a00" }}>
            {rec.nota}
          </div>

          {/* Variantes */}
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">3 variantes para probar</p>
          {vars.map((v, i) => {
            const desfasada = imagenDesfasada(v);
            return (
              <div key={i} className="bg-white rounded-2xl p-4 shadow-sm mb-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-bold text-gray-900">Variante {i + 1}</p>
                  <span className="text-[10px] font-semibold text-gray-500">Técnica: {v.original.angulo_hook}</span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.imagen} alt={`Creativo variante ${i + 1}`} className="w-full rounded-xl mb-2" style={{ opacity: desfasada || v.ocupado ? 0.5 : 1 }} />
                {desfasada && (
                  <button
                    type="button" onClick={() => renderizar(i, "4:5")} disabled={v.ocupado}
                    className="w-full text-xs font-bold rounded-xl py-2 mb-3 border-2" style={{ borderColor: NARANJA, color: "#8a5a00" }}
                  >
                    {v.ocupado ? "Actualizando…" : "Actualizar imagen con tus cambios"}
                  </button>
                )}

                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-2 mb-2">En la imagen</p>
                <Campo label="Titular de la imagen" valor={v.actual.titular} original={v.original.titular} onChange={(x) => editar(i, "titular", x)} />
                <Campo label="Subtítulo" valor={v.actual.subtitulo} original={v.original.subtitulo} onChange={(x) => editar(i, "subtitulo", x)} />
                <Campo label="Botón (CTA)" valor={v.actual.cta} original={v.original.cta} max={20} onChange={(x) => editar(i, "cta", x)} />

                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-2 mb-2">Para pegar en Meta</p>
                <Campo label="Texto principal" valor={v.actual.copy_primario} original={v.original.copy_primario} max={125} multilinea onChange={(x) => editar(i, "copy_primario", x)} />
                <Campo label="Titular de Meta" valor={v.actual.titular_meta} original={v.original.titular_meta} max={40} onChange={(x) => editar(i, "titular_meta", x)} />

                <div className={`grid ${v.esFoto ? "grid-cols-2" : "grid-cols-3"} gap-2 mt-2`}>
                  {v.esFoto ? (
                    <button type="button" onClick={() => descargar(v.imagen, `anuncio-o2wave-v${i + 1}.jpg`)} className="text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                      Descargar foto
                    </button>
                  ) : (
                    <>
                      <button type="button" disabled={v.ocupado} onClick={() => descargarFormato(i, "4:5")} className="text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                        Feed 4:5
                      </button>
                      <button type="button" disabled={v.ocupado} onClick={() => descargarFormato(i, "9:16")} className="text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                        Stories 9:16
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => copiarCopy(i)} className="text-xs font-bold rounded-xl py-2" style={{ background: VERDE, color: "#22330a" }}>
                    {copiado === i ? "¡Copiado!" : "Copiar texto"}
                  </button>
                </div>

                {esAdmin && v.esFoto && (
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <p className="text-[11px] text-gray-500 leading-snug">Con foto propia: descárgala y lánzala desde «Promocionar» en Instagram/Meta. El lanzamiento automático en Meta llegará también para fotos.</p>
                  </div>
                )}

                {esAdmin && !v.esFoto && (() => {
                  const L = lanz[i];
                  return (
                    <div className="mt-3 pt-3 border-t border-gray-100">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Lanzar automático en Meta</p>

                      {(!L || L.fase === "error") && (
                        <>
                          <button
                            type="button" disabled={v.ocupado} onClick={() => lanzar(i)}
                            className="w-full text-xs font-bold rounded-xl py-2.5 disabled:opacity-50"
                            style={{ background: NARANJA, color: "#101010" }}
                          >
                            Lanzar en Meta
                          </button>
                          {L?.error && <p className="text-xs text-red-600 mt-2">{L.error}</p>}
                        </>
                      )}

                      {L?.fase === "creando" && (
                        <button disabled className="w-full text-xs font-bold rounded-xl py-2.5 bg-gray-200 text-gray-500">
                          Creando borrador en Meta…
                        </button>
                      )}

                      {L?.fase === "confirmar" && L.resumen && L.borrador && (
                        <div className="rounded-xl p-3" style={{ background: "#fff7e6", border: "1px solid #f3d38a" }}>
                          <p className="text-xs font-semibold text-gray-800 mb-1">Borrador creado en Meta, en pausa. Aún no gasta nada.</p>
                          <p className="text-sm text-gray-900 mb-2">
                            Vas a lanzar con <b>{L.resumen.importeEur} €</b> durante <b>{L.resumen.dias} días</b> (≈ {L.resumen.eurDia} €/día) en la cuenta de Go2. ¿Confirmas?
                          </p>
                          <p className="text-[11px] text-gray-500 mb-3">Público: {L.resumen.edad} · {L.resumen.paises.join(", ")}. Meta cobra directamente a la cuenta de Go2.</p>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => confirmarActivar(i)} className="flex-1 text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                              Confirmar y activar
                            </button>
                            <button type="button" onClick={() => cancelarLanzamiento(i)} className="flex-1 text-xs font-bold rounded-xl py-2 border border-gray-300 text-gray-600">
                              Cancelar
                            </button>
                          </div>
                          <a href={L.borrador.adsManagerUrl} target="_blank" rel="noopener noreferrer" className="block text-center text-[11px] font-semibold underline text-gray-500 mt-2">
                            Revisar en Meta primero
                          </a>
                          {L.error && <p className="text-xs text-red-600 mt-2">{L.error}</p>}
                        </div>
                      )}

                      {L?.fase === "activando" && (
                        <button disabled className="w-full text-xs font-bold rounded-xl py-2.5 bg-gray-200 text-gray-500">
                          Activando…
                        </button>
                      )}

                      {L?.fase === "activo" && (
                        <div className="rounded-xl p-3" style={{ background: "#eef6dc", border: "1px solid #c6e08a" }}>
                          <p className="text-sm font-bold" style={{ color: "#3b6d11" }}>✓ Anuncio activo en Meta</p>
                          <p className="text-[11px] text-gray-600 mt-0.5 mb-2">{L.resumen?.importeEur} € · {L.resumen?.dias} días. Ya puede gastar.</p>
                          <div className="flex gap-2">
                            {L.borrador && (
                              <a href={L.borrador.adsManagerUrl} target="_blank" rel="noopener noreferrer" className="flex-1 text-center text-xs font-bold rounded-xl py-2 border border-gray-300 text-gray-700">
                                Ver en Meta
                              </a>
                            )}
                            <button type="button" onClick={() => pausar(i)} className="flex-1 text-xs font-bold rounded-xl py-2" style={{ background: "#fde2e1", color: "#9b1c1c" }}>
                              Pausar
                            </button>
                          </div>
                          {L.error && <p className="text-xs text-red-600 mt-2">{L.error}</p>}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}

          {/* Público */}
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 mt-2">Público</p>
          <div className="bg-white rounded-2xl p-4 shadow-sm mb-4">
            <Campo label="A quién" valor={publico.descripcion} original={rec.publico.descripcion} onChange={(x) => setPublico({ ...publico, descripcion: x })} />
            <Campo
              label="Intereses (separados por comas)" valor={publico.intereses.join(", ")} original={rec.publico.intereses.join(", ")}
              onChange={(x) => setPublico({ ...publico, intereses: x.split(",").map((s) => s.trimStart()) })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Edad" valor={publico.edad} original={rec.publico.edad} onChange={(x) => setPublico({ ...publico, edad: x })} />
              <Campo label="Ubicación" valor={publico.ubicacion} original={rec.publico.ubicacion} onChange={(x) => setPublico({ ...publico, ubicacion: x })} />
            </div>
          </div>

          {/* Presupuesto */}
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Presupuesto de prueba</p>
          <div className="bg-white rounded-2xl p-4 shadow-sm mb-4">
            <div className="grid grid-cols-2 gap-3">
              <Campo
                label="Total (€)" valor={String(presupuesto.importe_recomendado)} original={String(rec.presupuesto.importe_recomendado)}
                onChange={(x) => setPresupuesto({ ...presupuesto, importe_recomendado: Number(x.replace(",", ".")) || 0 })}
              />
              <Campo
                label="Días" valor={String(presupuesto.dias)} original={String(rec.presupuesto.dias)}
                onChange={(x) => setPresupuesto({ ...presupuesto, dias: parseInt(x, 10) || 0 })}
              />
            </div>
            <p className="text-xs text-gray-500">
              ≈ {presupuesto.dias > 0 ? (presupuesto.importe_recomendado / presupuesto.dias).toFixed(2) : "—"} €/día.
              Mínimo razonable: {rec.presupuesto.importe_min} €. Meta te lo cobra a ti directamente; o2Wave no toca tu dinero.
            </p>
          </div>

          {/* Cómo lanzarlo */}
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Cómo lanzarlo</p>
          <ol className="bg-white rounded-2xl p-4 shadow-sm text-xs text-gray-700 space-y-1.5 list-decimal list-inside">
            <li>Descarga el creativo de cada variante y publícalo (o súbelo en el Administrador de anuncios).</li>
            <li>Pulsa «Promocionar» y pega el texto copiado.</li>
            <li>Destino: {rec.destino}. Público y presupuesto: los de arriba.</li>
            <li>Lanza las 3 variantes, mide el coste por clic y quédate con la ganadora.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
