import { createAdminClient } from "@/lib/supabase-admin";

/**
 * Lectura del contador de seguidores (v1). Solo servidor (usa service role).
 * Devuelve, por cuenta, la serie diaria y los deltas calculados.
 *
 * Admin (Go2) ve las cuentas del autopost; un usuario normal ve las suyas.
 * El histórico arranca el día que empieza a guardarse (no hay datos pasados).
 */

export interface SerieDia {
  fecha: string;
  total: number;
  ig: number | null;
  fb: number | null;
}

export interface CuentaSeguidores {
  cuenta_id: string;
  etiqueta: string;
  actual: number | null;
  deltaHoy: number | null;
  delta7: number | null;
  serie: SerieDia[];
}

interface SnapRow {
  cuenta_id: string;
  etiqueta: string | null;
  fecha: string;
  ig_followers: number | null;
  fb_followers: number | null;
}

export async function obtenerSeguidores(opts: { esAdmin: boolean; userId: string }): Promise<CuentaSeguidores[]> {
  const admin = createAdminClient();
  const desde = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);

  let q = admin
    .from("follower_snapshots")
    .select("cuenta_id, etiqueta, fecha, ig_followers, fb_followers")
    .gte("fecha", desde)
    .order("fecha", { ascending: true });
  q = opts.esAdmin
    ? q.eq("fuente", "autopost")
    : q.eq("fuente", "user").eq("user_id", opts.userId);

  const { data } = await q;
  const rows = (data ?? []) as SnapRow[];

  const porCuenta = new Map<string, CuentaSeguidores>();
  for (const r of rows) {
    const total = r.ig_followers ?? r.fb_followers; // IG es la referencia; FB si no hay IG
    if (total === null) continue;
    let c = porCuenta.get(r.cuenta_id);
    if (!c) {
      c = { cuenta_id: r.cuenta_id, etiqueta: r.etiqueta ?? "Cuenta", actual: null, deltaHoy: null, delta7: null, serie: [] };
      porCuenta.set(r.cuenta_id, c);
    }
    if (r.etiqueta) c.etiqueta = r.etiqueta;
    c.serie.push({ fecha: r.fecha, total, ig: r.ig_followers, fb: r.fb_followers });
  }

  const out: CuentaSeguidores[] = [];
  for (const c of Array.from(porCuenta.values())) {
    const s = c.serie;
    if (s.length) c.actual = s[s.length - 1].total;
    if (s.length >= 2) c.deltaHoy = s[s.length - 1].total - s[s.length - 2].total;
    if (s.length >= 2) {
      const ultima = new Date(s[s.length - 1].fecha).getTime();
      // la foto más reciente que esté a 7+ días de la última
      const ref = [...s].reverse().find((p) => (ultima - new Date(p.fecha).getTime()) / 86400000 >= 7);
      if (ref) c.delta7 = s[s.length - 1].total - ref.total;
    }
    out.push(c);
  }

  out.sort((a, b) => (b.actual ?? 0) - (a.actual ?? 0));
  return out;
}
