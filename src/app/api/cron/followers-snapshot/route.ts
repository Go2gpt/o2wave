import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { META_GRAPH } from "@/lib/meta/config";
import { descifrarToken } from "@/lib/crypto-tokens";

export const maxDuration = 120;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Cron diario: guarda una foto del nº de seguidores de cada cuenta (Go2 +
// usuarios) en follower_snapshots. Idempotente por (fuente, cuenta_id, fecha):
// si se dispara dos veces el mismo día, el upsert sobrescribe la cifra.
// Lo dispara cron-job.org con Authorization: Bearer <CRON_SECRET>.

async function contar(id: string, token: string, extraField?: string): Promise<number | null> {
  try {
    const fields = extraField ? `followers_count,${extraField}` : "followers_count";
    const res = await fetch(
      `${META_GRAPH}/${id}?fields=${fields}&access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    );
    const json = await res.json();
    if (!res.ok || json?.error) return null;
    if (typeof json.followers_count === "number") return json.followers_count;
    if (extraField && typeof json[extraField] === "number") return json[extraField];
    return null;
  } catch {
    return null;
  }
}

interface Fila {
  fuente: string;
  cuenta_id: string;
  user_id: string | null;
  etiqueta: string | null;
  ig_user_id: string | null;
  fb_page_id: string | null;
  ig_followers: number | null;
  fb_followers: number | null;
  fecha: string;
}

export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const admin = createAdminClient();
  const hoy = new Date().toISOString().slice(0, 10);
  const filas: Fila[] = [];

  // 1) Cuentas Go2 (autopost_cuentas) activas.
  const { data: go2 } = await admin
    .from("autopost_cuentas")
    .select("id, etiqueta, ig_user_id, fb_page_id, token_cifrado")
    .eq("activo", true);
  for (const c of go2 ?? []) {
    let token: string;
    try { token = descifrarToken(c.token_cifrado); } catch { continue; }
    const ig = c.ig_user_id ? await contar(c.ig_user_id, token) : null;
    const fb = c.fb_page_id ? await contar(c.fb_page_id, token, "fan_count") : null;
    if (ig === null && fb === null) continue;
    filas.push({ fuente: "autopost", cuenta_id: c.id, user_id: null, etiqueta: c.etiqueta,
      ig_user_id: c.ig_user_id, fb_page_id: c.fb_page_id, ig_followers: ig, fb_followers: fb, fecha: hoy });
  }

  // 2) Cuentas conectadas por usuarios (user_social_accounts) activas.
  const { data: users } = await admin
    .from("user_social_accounts")
    .select("id, user_id, etiqueta, ig_user_id, fb_page_id, token_cifrado")
    .eq("activo", true);
  for (const c of users ?? []) {
    let token: string;
    try { token = descifrarToken(c.token_cifrado); } catch { continue; }
    const ig = c.ig_user_id ? await contar(c.ig_user_id, token) : null;
    const fb = c.fb_page_id ? await contar(c.fb_page_id, token, "fan_count") : null;
    if (ig === null && fb === null) continue;
    filas.push({ fuente: "user", cuenta_id: c.id, user_id: c.user_id, etiqueta: c.etiqueta,
      ig_user_id: c.ig_user_id, fb_page_id: c.fb_page_id, ig_followers: ig, fb_followers: fb, fecha: hoy });
  }

  let guardadas = 0;
  if (filas.length) {
    const { error } = await admin
      .from("follower_snapshots")
      .upsert(filas, { onConflict: "fuente,cuenta_id,fecha" });
    if (error) console.error("followers-snapshot upsert:", error.message);
    else guardadas = filas.length;
  }

  console.log(`cron followers-snapshot ${hoy}: ${guardadas}/${filas.length} guardadas`);
  return NextResponse.json({ fecha: hoy, cuentas: filas.length, guardadas });
}
