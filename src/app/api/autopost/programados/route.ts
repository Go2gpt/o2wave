import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAudit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Cola de publicaciones PROGRAMADAS a mano (tipo 'manual') que aún no han salido.
// GET: lista las futuras. DELETE: cancela una (la borra) si sigue 'scheduled'.
// Solo admin.

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const ahora = new Date().toISOString();
  const { data: posts } = await auth.admin
    .from("autopost_posts")
    .select("id, publish_at, imagen_url, texto, cuenta_id")
    .eq("estado", "scheduled").eq("tipo", "manual").gt("publish_at", ahora)
    .order("publish_at", { ascending: true });

  const cuentaIds = Array.from(new Set((posts || []).map((p) => p.cuenta_id)));
  const nombres: Record<string, string> = {};
  if (cuentaIds.length) {
    const { data: cuentas } = await auth.admin
      .from("autopost_cuentas").select("id, etiqueta, ig_username").in("id", cuentaIds);
    for (const c of cuentas || []) nombres[c.id] = c.ig_username ? `@${c.ig_username}` : c.etiqueta;
  }

  const programados = (posts || []).map((p) => ({
    id: p.id,
    publish_at: p.publish_at,
    imagen_url: p.imagen_url,
    cuenta: nombres[p.cuenta_id] || "cuenta",
    // Vista previa corta del texto (sin hashtags).
    preview: String(p.texto || "").replace(/#[^\s#]+/g, "").replace(/\s+/g, " ").trim().slice(0, 120),
  }));
  return NextResponse.json({ programados });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await request.json().catch(() => ({})) as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });

  const { data: post } = await auth.admin
    .from("autopost_posts").select("id, estado, tipo").eq("id", id).maybeSingle();
  if (!post) return NextResponse.json({ error: "No encontrada." }, { status: 404 });
  if (post.tipo !== "manual") return NextResponse.json({ error: "Solo se cancelan publicaciones programadas a mano." }, { status: 403 });
  if (post.estado !== "scheduled") {
    return NextResponse.json({ error: "Ya no se puede cancelar: está publicándose o ya se publicó." }, { status: 409 });
  }

  // Borrado condicionado a que siga 'scheduled' (evita cancelar una que el cron
  // acaba de tomar entre el GET y el DELETE).
  const { data: borrado } = await auth.admin
    .from("autopost_posts").delete().eq("id", id).eq("estado", "scheduled").select("id").maybeSingle();
  if (!borrado) return NextResponse.json({ error: "Ya no se puede cancelar (empezó a publicarse)." }, { status: 409 });

  return NextResponse.json({ ok: true });
}
