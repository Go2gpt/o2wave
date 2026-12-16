import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { recolorBannerDia } from "@/lib/packProcessor";
import type { PackDia } from "@/types";
import type { BannerVariante } from "@/lib/composeImage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COLORES: BannerVariante[] = ["dark", "light", "naranja", "lila", "verde", "azul", "rosa", "rojo"];

// Re-renderiza el banner de una pieza con otro color de marca (selector de color).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id, color } = await request.json() as { id?: string; color?: string };
  if (!id || !color || !COLORES.includes(color as BannerVariante)) {
    return NextResponse.json({ error: "Falta la pieza o el color no es válido." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin.from("piezas_diarias")
    .select("contenido").eq("id", id).eq("user_id", user.id).single();
  if (!row) return NextResponse.json({ error: "Pieza no encontrada." }, { status: 404 });

  try {
    const contenido = await recolorBannerDia(admin, user.id, row.contenido as PackDia, color as BannerVariante);
    const { error } = await admin.from("piezas_diarias")
      .update({ contenido, updated_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, imagen_url: contenido.imagen_url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error al recolorear" }, { status: 500 });
  }
}
