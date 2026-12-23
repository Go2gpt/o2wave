import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { canUseFeature, isPlanActivo } from "@/lib/plans";
import { fechasHoyManana, caducarPasadas, asegurarPiezas } from "@/lib/diaria";

export const maxDuration = 300;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Cron diario (~08:00 Madrid): para cada usuario con el generador activo deja
// listas las piezas de HOY y MAÑANA y descarta lo no usado de días pasados.
// Autoriza con `Authorization: Bearer $CRON_SECRET` (Vercel / cron-job.org).
// Idempotente: no duplica piezas ya activas.
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const admin = createAdminClient();

  // Audiencia: misma que el pack (usuarios que lo tenían activo). El generador
  // diario sustituye al pack semanal.
  const { data: usuarios, error } = await admin
    .from("profiles")
    .select("id, plan_actual, plan_estado, es_admin, pack_semanal_activo, tipo_entidad")
    .eq("pack_semanal_activo", true);
  if (error) {
    console.error("cron diaria-generar: error listando usuarios", error);
    return NextResponse.json({ error: "list_users_failed" }, { status: 500 });
  }

  const { hoy, manana } = fechasHoyManana();
  let procesados = 0, saltados = 0, fallidos = 0;

  for (const user of usuarios ?? []) {
    if (!canUseFeature(user, "pack_semanal") || !isPlanActivo(user)) { saltados++; continue; }
    try {
      await caducarPasadas(admin, user.id, hoy);
      await asegurarPiezas(admin, user.id, [hoy, manana]);
      procesados++;
    } catch (e) {
      console.error("cron diaria-generar: error", user.id, e instanceof Error ? e.message : e);
      fallidos++;
    }
  }

  return NextResponse.json({ procesados, saltados, fallidos, total: usuarios?.length ?? 0 });
}
