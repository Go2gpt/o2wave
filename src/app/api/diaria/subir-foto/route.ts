import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { componerFotoSubida } from "@/lib/packProcessor";
import type { PackDia } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 12_000_000; // 12 MB

// Opciones "Cámara" / "Archivos propios": sube una foto del usuario, le compone el
// titular y la pone en la pieza (sustituye al banner). Nunca pasa por IA.
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Formato inválido." }, { status: 400 }); }

  const id = form.get("id");
  const file = form.get("foto");
  if (typeof id !== "string" || !id || !(file instanceof File)) {
    return NextResponse.json({ error: "Falta la pieza o la foto." }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "El archivo no es una imagen." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "La foto es demasiado grande (máx. 12 MB)." }, { status: 413 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin.from("piezas_diarias")
    .select("contenido").eq("id", id).eq("user_id", user.id).single();
  if (!row) return NextResponse.json({ error: "Pieza no encontrada." }, { status: 404 });

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const contenido = await componerFotoSubida(admin, user.id, buf, row.contenido as PackDia);
    const { error } = await admin.from("piezas_diarias")
      .update({ contenido, updated_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, imagen_url: contenido.imagen_url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error al subir la foto" }, { status: 500 });
  }
}
