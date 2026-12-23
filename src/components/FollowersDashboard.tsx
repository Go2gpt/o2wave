"use client";

import { useMemo, useState } from "react";
import type { CuentaSeguidores } from "@/lib/followers";

const NARANJA = "#f9b23b";
const NARANJA_OSC = "#f0a020";

function fmt(n: number | null): string {
  return n === null ? "—" : n.toLocaleString("es-ES");
}

function Delta({ v }: { v: number | null }) {
  if (v === null) return null;
  const pos = v >= 0;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold"
      style={{ backgroundColor: pos ? "#f0f7e6" : "#fdeaea", color: pos ? "#3f6212" : "#b91c1c" }}
    >
      <span aria-hidden>{pos ? "▲" : "▼"}</span>
      {pos ? "+" : ""}{v.toLocaleString("es-ES")}
    </span>
  );
}

/** Gráfico de área en SVG puro (sin librerías). Sube/baja con la serie. */
function Grafico({ serie }: { serie: { fecha: string; total: number }[] }) {
  const W = 320, H = 120, P = 6;
  if (serie.length === 0) return null;

  if (serie.length === 1) {
    return (
      <div className="flex items-center justify-center text-sm text-gray-400" style={{ height: H }}>
        Un punto por ahora — el gráfico crece cada día.
      </div>
    );
  }

  const xs = serie.map((_, i) => P + (i * (W - 2 * P)) / (serie.length - 1));
  const vals = serie.map((p) => p.total);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const y = (v: number) => P + (1 - (v - min) / span) * (H - 2 * P);
  const pts = serie.map((p, i) => `${xs[i].toFixed(1)},${y(p.total).toFixed(1)}`);
  const linea = `M ${pts.join(" L ")}`;
  const area = `M ${xs[0].toFixed(1)},${(H - P).toFixed(1)} L ${pts.join(" L ")} L ${xs[xs.length - 1].toFixed(1)},${(H - P).toFixed(1)} Z`;
  const ult = serie.length - 1;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img"
      aria-label={`Evolución de seguidores de ${fmt(vals[0])} a ${fmt(vals[ult])}`}>
      <path d={area} fill={NARANJA} fillOpacity="0.12" />
      <path d={linea} fill="none" stroke={NARANJA} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={xs[ult]} cy={y(vals[ult])} r="4" fill={NARANJA_OSC} />
    </svg>
  );
}

export default function FollowersDashboard({ cuentas }: { cuentas: CuentaSeguidores[] }) {
  const [sel, setSel] = useState(0);
  const [rango, setRango] = useState<7 | 30>(30);

  const cuenta = cuentas[sel];
  const serieRango = useMemo(() => {
    if (!cuenta) return [];
    return cuenta.serie.slice(-rango);
  }, [cuenta, rango]);

  if (cuentas.length === 0) {
    return (
      <div className="bg-white rounded-2xl p-6 shadow-sm text-center">
        <div className="text-4xl mb-3">📈</div>
        <p className="text-base font-bold text-gray-800 mb-1">Aún no hay datos</p>
        <p className="text-sm text-gray-500 leading-relaxed">
          El recuento de seguidores empieza hoy. Mañana verás tu primer avance y el
          gráfico irá creciendo día a día.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Héroe: cuenta principal */}
      <div className="bg-white rounded-2xl p-5 shadow-sm mb-4">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm text-gray-500">{cuenta.etiqueta}</span>
          <span className="text-xs text-gray-400">actualizado a diario</span>
        </div>
        <div className="flex items-end gap-3 mb-1">
          <span className="text-5xl font-bold text-gray-900 leading-none tabular-nums">{fmt(cuenta.actual)}</span>
          <Delta v={cuenta.deltaHoy} />
        </div>
        <p className="text-sm text-gray-500">
          {cuenta.delta7 !== null
            ? `${cuenta.delta7 >= 0 ? "+" : ""}${cuenta.delta7.toLocaleString("es-ES")} en 7 días`
            : "seguidores"}
        </p>
      </div>

      {/* Gráfico + rango */}
      <div className="bg-white rounded-2xl p-5 shadow-sm mb-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-bold text-gray-800">Crecimiento</span>
          <div className="flex gap-1 rounded-lg p-0.5" style={{ backgroundColor: "#f3f4f6" }}>
            {([7, 30] as const).map((r) => (
              <button key={r} type="button" onClick={() => setRango(r)}
                className="px-3 py-1 rounded-md text-xs font-bold transition-colors"
                style={rango === r ? { backgroundColor: "white", color: NARANJA_OSC, boxShadow: "0 1px 2px rgba(0,0,0,0.08)" } : { color: "#9ca3af" }}>
                {r} días
              </button>
            ))}
          </div>
        </div>
        <Grafico serie={serieRango} />
      </div>

      {/* Cuentas (si hay más de una, se puede cambiar la del gráfico) */}
      {cuentas.length > 1 && (
        <div className="grid grid-cols-1 gap-2">
          {cuentas.map((c, i) => (
            <button key={c.cuenta_id} type="button" onClick={() => setSel(i)}
              className="flex items-center justify-between bg-white rounded-xl px-4 py-3 shadow-sm text-left transition-all active:scale-[0.99]"
              style={i === sel ? { outline: `2px solid ${NARANJA}` } : undefined}>
              <div>
                <div className="text-sm font-bold text-gray-800">{c.etiqueta}</div>
                <div className="text-xs text-gray-500">{fmt(c.actual)} seguidores</div>
              </div>
              <Delta v={c.deltaHoy} />
            </button>
          ))}
        </div>
      )}

      <p className="text-xs text-gray-400 text-center mt-4 leading-relaxed">
        El recuento empieza el día que instalas la app: el histórico se construye desde ahí.
      </p>
    </div>
  );
}
