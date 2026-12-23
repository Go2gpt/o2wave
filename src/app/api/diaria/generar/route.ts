import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { canUseFeature, isPlanActivo } from "@/lib/plans";
import { fechasHoyManana, caducarPasadas, asegurarPiezas } from "@/lib/diaria";

export const maxDuration = 300; // generar 1-2 piezas (texto + imagen) puede tardar
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Genera las piezas de hoy y mañana que falten (uso manual: primer arranque o
// "Generar ahora"). Idempotente: no duplica las que ya existan activas.
export async function POST() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, plan_actual, plan_estado, es_admin, tipo_entidad")
    .eq("id", user.id).single();
  if (!profile || !canUseFeature(profile, "pack_semanal") || !isPlanActivo(profile)) {
    return NextResponse.json({ error: "Tu plan no incluye esta función." }, { status: 403 });
  }

  const { hoy, manana } = fechasHoyManana();
  await caducarPasadas(admin, user.id, hoy);
  const piezas = await asegurarPiezas(admin, user.id, [hoy, manana]);

  return NextResponse.json({ hoy, manana, piezas });
}
