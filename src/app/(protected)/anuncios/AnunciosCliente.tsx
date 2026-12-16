"use client";

import { useState } from "react";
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

export default function AnunciosCliente() {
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

  async function generar() {
    if (!perfil) return;
    setCargando(true); setError(null);
    try {
      const res = await fetch("/api/anuncios", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "recomendar", angulo: perfil, objetivo, contexto }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar el anuncio");
      const r = data.recomendacion as RecomendacionAnuncio;
      setRec(r);
      setPublico({ ...r.publico, intereses: [...r.publico.intereses] });
      setPresupuesto({ ...r.presupuesto });
      setVars(r.variantes.map((v, i) => ({
        original: v, actual: { ...v },
        pintado: { titular: v.titular, subtitulo: v.subtitulo, cta: v.cta },
        imagen: (data.creativos as string[])[i],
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

                <div className="grid grid-cols-3 gap-2 mt-2">
                  <button type="button" disabled={v.ocupado} onClick={() => descargarFormato(i, "4:5")} className="text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                    Feed 4:5
                  </button>
                  <button type="button" disabled={v.ocupado} onClick={() => descargarFormato(i, "9:16")} className="text-xs font-bold rounded-xl py-2" style={{ background: "#101010", color: "#fff" }}>
                    Stories 9:16
                  </button>
                  <button type="button" onClick={() => copiarCopy(i)} className="text-xs font-bold rounded-xl py-2" style={{ background: VERDE, color: "#22330a" }}>
                    {copiado === i ? "¡Copiado!" : "Copiar texto"}
                  </button>
                </div>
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
