"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sonarPublicado } from "@/lib/sonido";

interface CuentaOpt {
  id: string;
  etiqueta: string;
  ig_username: string | null;
  es_predeterminada: boolean;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Publica (ahora) o PROGRAMA (día elegido, 08:00) en la cuenta conectada elegida.
// Una sola selección de cuenta para ambas acciones. "Programar" solo aparece si la
// cuenta seleccionada tiene auto-publicación configurada (cuenta de autopost).
// Solo Instagram/Facebook (el resto va por Compartir nativo).
export default function PublicarEnCuenta({ redSocial, texto, imagenUrl, formato }: {
  redSocial: string; texto: string; imagenUrl: string | null; formato?: string | null;
}) {
  const router = useRouter();
  const soportado = redSocial === "Instagram" || redSocial === "Facebook";
  const esStory = formato === "Story 9:16";
  const [habilitado, setHabilitado] = useState<boolean | null>(null);
  const [cuentas, setCuentas] = useState<CuentaOpt[] | null>(null);
  const [sel, setSel] = useState("");
  const [pub, setPub] = useState(false);
  const [res, setRes] = useState<{ tipo: "ok" | "error"; msg: string; url?: string } | null>(null);

  // Programación
  const [programables, setProgramables] = useState<Set<string>>(new Set()); // ig_username (minúsculas) con auto-publicación
  const [modo, setModo] = useState<"ahora" | "programar">("ahora");
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  const [fecha, setFecha] = useState(ymd(manana));
  const [prog, setProg] = useState(false);
  const [progRes, setProgRes] = useState<{ tipo: "ok" | "error"; msg: string } | null>(null);

  useEffect(() => {
    if (!soportado) return;
    fetch("/api/social/cuentas")
      .then((r) => r.json())
      .then((d) => {
        setHabilitado(d.habilitado !== false);
        const cs: CuentaOpt[] = d.cuentas || [];
        setCuentas(cs);
        const def = cs.find((c) => c.es_predeterminada) || cs[0];
        if (def) setSel(def.id);
      })
      .catch(() => { setHabilitado(false); setCuentas([]); });
    // Cuentas que admiten programación (auto-publicación). 403/err → conjunto vacío.
    fetch("/api/autopost/programar")
      .then((r) => (r.ok ? r.json() : { cuentas: [] }))
      .then((d: { cuentas?: { ig_username?: string | null; tiene_ig?: boolean }[] }) => {
        const set = new Set<string>(
          (d.cuentas || [])
            .filter((c) => c.tiene_ig && c.ig_username)
            .map((c) => String(c.ig_username).toLowerCase()),
        );
        setProgramables(set);
      })
      .catch(() => { /* sin programación */ });
  }, [soportado]);

  if (!soportado) return null;
  if (esStory && redSocial !== "Instagram") return null;
  if (habilitado === null || habilitado === false) return null;

  const cuentaSel = cuentas?.find((c) => c.id === sel) || null;
  const multi = (cuentas?.length ?? 0) >= 2;
  const cuentasProgramables = (cuentas || []).filter((c) => c.ig_username && programables.has(c.ig_username.toLowerCase()));
  const puedeProgramar = !esStory && (
    sel === "ambas"
      ? cuentasProgramables.length >= 2
      : !!cuentaSel?.ig_username && programables.has(cuentaSel.ig_username.toLowerCase())
  );

  const publicar = async () => {
    if (!sel) return;
    setPub(true); setRes(null);
    try {
      const objetivos = sel === "ambas" ? (cuentas || []) : (cuentaSel ? [cuentaSel] : []);
      if (objetivos.length === 0) throw new Error("Elige una cuenta.");
      const ok: string[] = [];
      const fallos: string[] = [];
      let ultimaUrl: string | undefined;
      for (const c of objetivos) {
        const etiqueta = c.ig_username ? `@${c.ig_username}` : c.etiqueta;
        try {
          const r = await fetch("/api/social/publicar", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cuenta_id: c.id, texto, imagen_url: imagenUrl, red_social: redSocial, formato }),
          });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || "Error");
          ok.push(etiqueta); ultimaUrl = d.url || ultimaUrl;
        } catch (err) {
          fallos.push(`${etiqueta}: ${err instanceof Error ? err.message : "error"}`);
        }
      }
      if (ok.length && !fallos.length) {
        setRes({ tipo: "ok", msg: esStory ? "¡Story publicada!" : `¡Publicado en ${ok.join(", ")}!`, url: objetivos.length === 1 ? ultimaUrl : undefined });
        sonarPublicado();
        setTimeout(() => router.push("/dashboard"), 1200);
      } else if (ok.length) {
        setRes({ tipo: "error", msg: `Publicado en ${ok.join(", ")}. Falló: ${fallos.join(" · ")}` });
      } else {
        throw new Error(fallos.join(" · ") || "Error al publicar");
      }
    } catch (e) {
      setRes({ tipo: "error", msg: e instanceof Error ? e.message : "Error al publicar" });
    } finally {
      setPub(false);
    }
  };

  const programar = async () => {
    if (!sel || !fecha) return;
    setProg(true); setProgRes(null);
    try {
      const body = sel === "ambas"
        ? { ambas: true, fecha, texto, imagen_url: imagenUrl }
        : { cuenta_social_id: sel, fecha, texto, imagen_url: imagenUrl };
      const r = await fetch("/api/autopost/programar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error");
      const f = new Date(`${fecha}T08:00:00`);
      setProgRes({ tipo: "ok", msg: `Programado para el ${f.toLocaleDateString("es-ES", { day: "numeric", month: "long" })} a las 08:00 en ${d.cuenta}` });
      setTimeout(() => router.push("/programados"), 1200);
    } catch (e) {
      setProgRes({ tipo: "error", msg: e instanceof Error ? e.message : "Error al programar" });
    } finally {
      setProg(false);
    }
  };

  const tab = (activo: boolean): React.CSSProperties => activo
    ? { backgroundColor: "#fff", color: "#b9791a", boxShadow: "0 1px 2px rgba(0,0,0,.08)" }
    : { backgroundColor: "transparent", color: "#9a7b4f" };

  return (
    <div className="px-4 pt-1 pb-3">
      <div className="rounded-xl p-3" style={{ backgroundColor: "#fff8ef", border: "1px solid #f9d9a8" }}>
        <p className="text-sm font-bold" style={{ color: "#b9791a" }}>Publicar {esStory ? "story" : "en tu cuenta"} · {redSocial}</p>
        {esStory && (
          <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">Se publica la imagen tal cual. Las menciones y stickers (si los necesitas) se añaden a mano al publicar.</p>
        )}
        {cuentas === null ? (
          <p className="text-xs text-gray-400 mt-1">Cargando cuentas…</p>
        ) : cuentas.length === 0 ? (
          <p className="text-xs text-gray-600 mt-1 leading-relaxed">
            Conecta una cuenta en tu{" "}
            <Link href="/perfil" className="font-semibold" style={{ color: "#f9b23b" }}>perfil</Link>{" "}
            para publicar directamente aquí, sin depender de la cuenta que tengas abierta en el móvil.
          </p>
        ) : (
          <>
            {/* Desplegable ÚNICO de cuenta (vale para publicar ahora y para programar). */}
            <select value={sel} onChange={(e) => { setSel(e.target.value); setRes(null); setProgRes(null); }}
              className="mt-2 w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm font-medium bg-white focus:outline-none">
              {multi && <option value="ambas">📣 Las dos cuentas</option>}
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.ig_username ? `@${c.ig_username}` : c.etiqueta}{c.es_predeterminada ? " (predeterminada)" : ""}
                </option>
              ))}
            </select>

            {/* Conmutador Ahora / Programar (solo si la cuenta admite auto-publicación). */}
            {puedeProgramar && (
              <div className="mt-2 flex gap-1 p-1 rounded-xl" style={{ backgroundColor: "#f3e7d2" }}>
                <button type="button" onClick={() => setModo("ahora")}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold transition-all" style={tab(modo === "ahora")}>
                  Publicar ahora
                </button>
                <button type="button" onClick={() => setModo("programar")}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold transition-all" style={tab(modo === "programar")}>
                  🗓️ Programar un día
                </button>
              </div>
            )}

            {(!puedeProgramar || modo === "ahora") ? (
              <>
                <button onClick={publicar} disabled={pub || !sel}
                  className="mt-2 w-full py-2.5 rounded-xl font-bold text-white text-sm active:scale-[0.98] transition-all disabled:opacity-50"
                  style={{ backgroundColor: "#f9b23b" }}>
                  {pub ? "Publicando…" : (esStory ? "Publicar story" : `Publicar en ${redSocial}`)}
                </button>
                {res && (
                  <div className="mt-2 text-sm font-medium" style={{ color: res.tipo === "ok" ? "#3f6212" : "#b91c1c" }}>
                    {res.tipo === "ok"
                      ? <><span style={{ display: "inline-block", animation: "o2pop .45s cubic-bezier(.2,1.4,.4,1)" }}>✓</span> {res.msg}</>
                      : `⚠️ ${res.msg}`}
                    {res.url && <> · <a href={res.url} target="_blank" rel="noopener" className="underline">ver publicación</a></>}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-[11px] text-gray-500 mt-2 leading-snug">Se publica sola a las <b>08:00</b> del día que elijas.</p>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-2 mb-1">Día</label>
                <input type="date" value={fecha} min={ymd(new Date())} onChange={(e) => setFecha(e.target.value)}
                  className="w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm font-medium bg-white focus:outline-none" />
                <button onClick={programar} disabled={prog || !sel || !fecha || !imagenUrl}
                  className="mt-2 w-full py-2.5 rounded-xl font-bold text-white text-sm active:scale-[0.98] transition-all disabled:opacity-50"
                  style={{ backgroundColor: "#2B6FB2" }}>
                  {prog ? "Programando…" : "Programar a las 08:00"}
                </button>
                {!imagenUrl && <p className="text-[11px] mt-1" style={{ color: "#b45309" }}>Instagram necesita una imagen para programar.</p>}
                {progRes && (
                  <div className="mt-2 text-sm font-medium" style={{ color: progRes.tipo === "ok" ? "#1f5a96" : "#b91c1c" }}>
                    {progRes.tipo === "ok" ? `✓ ${progRes.msg}` : `⚠️ ${progRes.msg}`}
                  </div>
                )}
                <Link href="/programados" className="mt-2 inline-block text-xs font-bold" style={{ color: "#1f5a96" }}>Ver / cancelar programados →</Link>
              </>
            )}
          </>
        )}
        <style>{`@keyframes o2pop{0%{transform:scale(0);opacity:0}60%{transform:scale(1.3)}100%{transform:scale(1);opacity:1}}`}</style>
      </div>
    </div>
  );
}
