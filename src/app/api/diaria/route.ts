import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { fechasHoyManana, caducarPasadas, leerPiezas } from "@/lib/diaria";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Lee (sin generar) las piezas activas de hoy y mañana del usuario. La
// generación pesada corre en el cron diario o en /api/diaria/generar.
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const admin = createAdminClient();
  const { hoy, manana } = fechasHoyManana();
  await caducarPasadas(admin, user.id, hoy);
  const piezas = await leerPiezas(admin, user.id, [hoy, manana]);

  return NextResponse.json({ hoy, manana, piezas });
}
