"use client";

import { useEffect, useState } from "react";

interface CuentaProg {
  id: string;
  etiqueta: string;
  ig_username: string | null;
  fb_page_nombre: string | null;
  tiene_ig: boolean;
  tiene_fb: boolean;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Programa la publicación en una cuenta de autopost (go2.bcn / o2wave.app): el
// cron horario la publica sola a las 08:00 del día elegido. Solo se muestra si el
// usuario tiene cuentas de autopost (admin); si no, no renderiza nada.
export default function ProgramarPublicacion({ redSocial, texto, imagenUrl }: {
  redSocial: string; texto: string; imagenUrl: string | null;
}) {
  const soportado = redSocial === "Instagram" || redSocial === "Facebook";
  const [cuentas, setCuentas] = useState<CuentaProg[] | null>(null);
  const [sel, setSel] = useState("");
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  const [fecha, setFecha] = useState(ymd(manana));
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState<{ tipo: "ok" | "error"; msg: string } | null>(null);

  useEffect(() => {
    if (!soportado) return;
    fetch("/api/autopost/programar")
      .then((r) => (r.ok ? r.json() : { cuentas: [] }))
      .then((d) => { const cs: CuentaProg[] = d.cuentas || []; setCuentas(cs); if (cs[0]) setSel(cs[0].id); })
      .catch(() => setCuentas([]));
  }, [soportado]);

  if (!soportado) return null;
  if (cuentas === null) return null;      // cargando (evita parpadeo)
  if (cuentas.length === 0) return null;  // sin cuentas de autopost / no admin

  const nombre = (c: CuentaProg) => (c.ig_username ? `@${c.ig_username}` : c.fb_page_nombre || c.etiqueta);

  const programar = async () => {
    if (!sel || !fecha) return;
    setEnviando(true); setRes(null);
    try {
      const r = await fetch("/api/autopost/programar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cuenta_id: sel, fecha, texto, imagen_url: imagenUrl, red: "instagram" }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error");
      const f = new Date(`${fecha}T08:00:00`);
      setRes({ tipo: "ok", msg: `Programado para el ${f.toLocaleDateString("es-ES", { day: "numeric", month: "long" })} a las 08:00 en ${d.cuenta}` });
    } catch (e) {
      setRes({ tipo: "error", msg: e instanceof Error ? e.message : "Error al programar" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="px-4 pt-1 pb-3">
      <div className="rounded-xl p-3" style={{ backgroundColor: "#f3f8ff", border: "1px solid #bfdcff" }}>
        <p className="text-sm font-bold" style={{ color: "#1f5a96" }}>🗓️ Programar publicación · {redSocial}</p>
        <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">Se publica sola a las <b>08:00</b> del día que elijas. Tú solo eliges la cuenta y el día.</p>

        <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-2 mb-1">Cuenta</label>
        <select value={sel} onChange={(e) => setSel(e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm font-medium bg-white focus:outline-none">
          {cuentas.map((c) => <option key={c.id} value={c.id}>{nombre(c)}</option>)}
        </select>

        <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-2 mb-1">Día</label>
        <input type="date" value={fecha} min={ymd(new Date())} onChange={(e) => setFecha(e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-3 py-2 text-sm font-medium bg-white focus:outline-none" />

        <button onClick={programar} disabled={enviando || !sel || !fecha || !imagenUrl}
          className="mt-2 w-full py-2.5 rounded-xl font-bold text-white text-sm active:scale-[0.98] transition-all disabled:opacity-50"
          style={{ backgroundColor: "#2B6FB2" }}>
          {enviando ? "Programando…" : "Programar a las 08:00"}
        </button>
        {!imagenUrl && <p className="text-[11px] mt-1" style={{ color: "#b45309" }}>Instagram necesita una imagen para programar.</p>}
        {res && (
          <div className="mt-2 text-sm font-medium" style={{ color: res.tipo === "ok" ? "#1f5a96" : "#b91c1c" }}>
            {res.tipo === "ok" ? `✓ ${res.msg}` : `⚠️ ${res.msg}`}
          </div>
        )}
      </div>
    </div>
  );
}
