import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Marca una pieza como 'programada' o 'publicada' tras programarla/publicarla
// con los flujos existentes (/api/social/programar, publicar en cuenta). Así la
// pieza NO caduca y queda como registro.
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id, estado, scheduled_post_id } = await request.json() as {
    id?: string; estado?: "programada" | "publicada"; scheduled_post_id?: string | null;
  };
  if (!id || (estado !== "programada" && estado !== "publicada")) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const admin = createAdminClient();
  const patch: Record<string, unknown> = { estado, updated_at: new Date().toISOString() };
  if (scheduled_post_id !== undefined) patch.scheduled_post_id = scheduled_post_id;
  const { error } = await admin.from("piezas_diarias")
    .update(patch).eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
