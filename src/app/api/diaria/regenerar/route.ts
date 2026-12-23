import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { canUseFeature, isPlanActivo } from "@/lib/plans";
import { regenerarPieza, leerPiezas } from "@/lib/diaria";

export const maxDuration = 300;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Sustituye la pieza de una fecha por otra nueva (rota el tipo para variar).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { fecha } = await request.json() as { fecha?: string };
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles").select("id, plan_actual, plan_estado, es_admin, tipo_entidad").eq("id", user.id).single();
  if (!profile || !canUseFeature(profile, "pack_semanal") || !isPlanActivo(profile)) {
    return NextResponse.json({ error: "Tu plan no incluye esta función." }, { status: 403 });
  }

  try {
    await regenerarPieza(admin, user.id, fecha);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "fallo" }, { status: 500 });
  }
  const [pieza] = await leerPiezas(admin, user.id, [fecha]);
  return NextResponse.json({ ok: true, pieza: pieza ?? null });
}
