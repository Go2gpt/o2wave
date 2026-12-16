import type { SupabaseClient } from "@supabase/supabase-js";
import type { PackDia } from "@/types";
import { generarContenidoDia } from "@/lib/packProcessor";

/* ---------------------------------------------------------------------------
 * Generador diario "hoy + mañana". Una pieza por día; si no se usa, caduca y
 * rueda al siguiente. Reutiliza el motor del pack (packProcessor) pero sin PDF
 * ni 7 imágenes → ligero. Tabla: piezas_diarias.
 * ------------------------------------------------------------------------- */

export type EstadoPieza = "generada" | "programada" | "publicada" | "descartada";

export interface PiezaDiaria {
  id: string;
  user_id: string;
  fecha: string;          // YYYY-MM-DD
  estado: EstadoPieza;
  contenido: PackDia;
  scheduled_post_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Hoy y mañana en el calendario de Madrid (YYYY-MM-DD). */
export function fechasHoyManana(): { hoy: string; manana: string } {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
  const d = new Date(hoy + "T12:00:00"); // mediodía evita saltos por DST/zona
  d.setDate(d.getDate() + 1);
  const manana = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { hoy, manana };
}

/** Índice de rotación estable por fecha (días desde una época fija) → da
 *  variedad de tipo de contenido y red sin guardar estado. */
const ROT_EPOCH = Date.UTC(2026, 0, 1);
export function rotIdxDe(fecha: string): number {
  const t = new Date(fecha + "T00:00:00Z").getTime();
  return Math.floor((t - ROT_EPOCH) / 86_400_000);
}

/** Pieza activa (no descartada) más reciente por fecha. */
function unaPorFecha(rows: PiezaDiaria[], fechas: string[]): PiezaDiaria[] {
  const porFecha = new Map<string, PiezaDiaria>();
  for (const p of rows) if (!porFecha.has(p.fecha)) porFecha.set(p.fecha, p);
  return fechas.map((f) => porFecha.get(f)).filter((x): x is PiezaDiaria => !!x);
}

/** Lee las piezas activas de las fechas dadas (sin generar). */
export async function leerPiezas(admin: SupabaseClient, userId: string, fechas: string[]): Promise<PiezaDiaria[]> {
  const { data } = await admin.from("piezas_diarias")
    .select("*").eq("user_id", userId).in("fecha", fechas).neq("estado", "descartada")
    .order("created_at", { ascending: false });
  return unaPorFecha((data || []) as PiezaDiaria[], fechas);
}

/** Genera la pieza de una fecha e inserta la fila. Devuelve el contenido. Lanza si falla. */
export async function generarEInsertar(
  admin: SupabaseClient, userId: string, fecha: string, rotIdx: number,
  opts: { evitarTipo?: string } = {},
): Promise<PackDia> {
  const contenido = await generarContenidoDia(admin, userId, fecha, rotIdx, opts);
  const { error } = await admin.from("piezas_diarias")
    .insert({ user_id: userId, fecha, estado: "generada", contenido });
  if (error) throw new Error(error.message);
  return contenido;
}

/** Asegura piezas activas para las fechas; genera solo las que falten.
 *  Fuerza variedad: cada pieza nueva evita el tipo de la anterior (hoy≠mañana).
 *  Tolerante: un fallo en una fecha no impide la otra. Devuelve las activas. */
export async function asegurarPiezas(admin: SupabaseClient, userId: string, fechas: string[]): Promise<PiezaDiaria[]> {
  let tipoPrevio: string | undefined;
  for (const fecha of fechas) {
    const { data: existe } = await admin.from("piezas_diarias")
      .select("id, contenido").eq("user_id", userId).eq("fecha", fecha).neq("estado", "descartada").limit(1);
    if (existe && existe.length) {
      const c = (existe[0] as { contenido?: PackDia }).contenido;
      if (c?.tipo_contenido) tipoPrevio = c.tipo_contenido;
      continue;
    }
    try {
      const dia = await generarEInsertar(admin, userId, fecha, rotIdxDe(fecha), { evitarTipo: tipoPrevio });
      if (dia.tipo_contenido) tipoPrevio = dia.tipo_contenido;
    } catch (e) {
      console.error(`asegurarPiezas: fallo ${userId} ${fecha}:`, e instanceof Error ? e.message : e);
    }
  }
  return leerPiezas(admin, userId, fechas);
}

/** Descarta las piezas SIN tocar (estado 'generada') de fechas ya pasadas.
 *  Las programadas/publicadas se conservan como registro. */
export async function caducarPasadas(admin: SupabaseClient, userId: string, hoy: string): Promise<void> {
  await admin.from("piezas_diarias")
    .update({ estado: "descartada", updated_at: new Date().toISOString() })
    .eq("user_id", userId).lt("fecha", hoy).eq("estado", "generada");
}

/** Regenera (sustituye) la pieza activa de una fecha: descarta la actual y crea
 *  otra, rotando el tipo para que no salga igual. */
export async function regenerarPieza(admin: SupabaseClient, userId: string, fecha: string): Promise<void> {
  const { data: activa } = await admin.from("piezas_diarias")
    .select("contenido").eq("user_id", userId).eq("fecha", fecha).neq("estado", "descartada")
    .order("created_at", { ascending: false }).limit(1);
  const tipoActual = (activa?.[0] as { contenido?: PackDia } | undefined)?.contenido?.tipo_contenido;
  const { count } = await admin.from("piezas_diarias")
    .select("id", { count: "exact", head: true }).eq("user_id", userId).eq("fecha", fecha);
  await admin.from("piezas_diarias")
    .update({ estado: "descartada", updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("fecha", fecha).neq("estado", "descartada");
  await generarEInsertar(admin, userId, fecha, rotIdxDe(fecha) + (count || 0), { evitarTipo: tipoActual });
}
