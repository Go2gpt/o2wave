import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Resolución de la configuración del lanzamiento de anuncios (modo anuncio
 * automático). TODO viene de variables de entorno o de la cuenta conectada —
 * NUNCA hay tokens ni ids cableados en el código.
 *
 *   META_AD_ACCOUNT_ID   cuenta publicitaria, p. ej. act_2491154304305115
 *   META_ADS_USER_TOKEN  user token (o token de usuario del sistema) con ads_management
 *   META_ADS_PAGE_ID     (opcional) Página de FB que respalda el anuncio; si no,
 *                        se usa la fb_page_id de la cuenta de autopost activa.
 */

export function adsLanzamientoConfigurado(): boolean {
  return !!process.env.META_AD_ACCOUNT_ID && !!process.env.META_ADS_USER_TOKEN;
}

export function getAdAccountId(): string {
  return (process.env.META_AD_ACCOUNT_ID || "").trim();
}

export function getAdsUserToken(): string {
  return (process.env.META_ADS_USER_TOKEN || "").trim();
}

/** "25-60", "25 a 60", "+25"… → { min, max } acotado a los límites de Meta (13–65). */
export function parseEdad(edad: string): { min: number; max: number } {
  const nums = (edad.match(/\d+/g) || []).map((n) => parseInt(n, 10));
  let min = nums[0] ?? 18;
  let max = nums[1] ?? 65;
  if (max < min) [min, max] = [max, min];
  min = Math.max(13, Math.min(min, 65));
  max = Math.max(min, Math.min(max, 65));
  return { min, max };
}

/** Mapa mínimo de ubicaciones de texto a códigos de país ISO-2 (modo anuncio). */
const PAISES: Record<string, string> = {
  "espana": "ES", "españa": "ES", "spain": "ES",
  "portugal": "PT", "francia": "FR", "france": "FR",
  "mexico": "MX", "méxico": "MX", "argentina": "AR",
  "colombia": "CO", "chile": "CL", "italia": "IT",
};

/** "España", "España, Portugal" → ["ES"] / ["ES","PT"]; por defecto ["ES"]. */
export function parsePaises(ubicacion: string): string[] {
  const trozos = ubicacion.split(/[,/·]|\by\b/i).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const codigos = trozos
    .map((t) => PAISES[t] || (/^[a-z]{2}$/.test(t) ? t.toUpperCase() : ""))
    .filter(Boolean);
  return codigos.length ? Array.from(new Set(codigos)) : ["ES"];
}

/**
 * Página de FB que respalda el anuncio: env META_ADS_PAGE_ID o, si no está, la
 * fb_page_id de la primera cuenta de autopost activa (la de Go2.Bcn).
 */
export async function resolverPageId(admin: SupabaseClient): Promise<string | null> {
  const env = (process.env.META_ADS_PAGE_ID || "").trim();
  if (env) return env;
  const { data } = await admin
    .from("autopost_cuentas")
    .select("fb_page_id, activo")
    .eq("activo", true)
    .not("fb_page_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data?.fb_page_id as string | undefined) || null;
}
