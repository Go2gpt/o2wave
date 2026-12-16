import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import type { PackDia } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Edita a mano el texto/titular/hashtags de una pieza (sin regenerar la imagen).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id, titular, texto, hashtags } = await request.json() as {
    id?: string; titular?: string; texto?: string; hashtags?: string[];
  };
  if (!id) return NextResponse.json({ error: "Falta la pieza." }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin.from("piezas_diarias")
    .select("contenido").eq("id", id).eq("user_id", user.id).single();
  if (!row) return NextResponse.json({ error: "Pieza no encontrada." }, { status: 404 });

  const contenido = { ...(row.contenido as PackDia) };
  if (typeof titular === "string") contenido.titular = titular;
  if (typeof texto === "string") contenido.texto = texto;
  if (Array.isArray(hashtags)) contenido.hashtags = hashtags.filter((h): h is string => typeof h === "string");

  const { error } = await admin.from("piezas_diarias")
    .update({ contenido, updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
