import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { fotoIADia } from "@/lib/packProcessor";
import type { PackDia } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120; // generar imagen IA puede tardar

// Opción "Crear IA": genera una foto con IA para la pieza (sustituye al banner).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id } = await request.json() as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta la pieza." }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin.from("piezas_diarias")
    .select("contenido").eq("id", id).eq("user_id", user.id).single();
  if (!row) return NextResponse.json({ error: "Pieza no encontrada." }, { status: 404 });

  try {
    const contenido = await fotoIADia(admin, user.id, row.contenido as PackDia);
    const { error } = await admin.from("piezas_diarias")
      .update({ contenido, updated_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, imagen_url: contenido.imagen_url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error al generar la imagen" }, { status: 500 });
  }
}
