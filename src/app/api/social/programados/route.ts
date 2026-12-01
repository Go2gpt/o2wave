import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { publicarPieza } from "@/lib/meta/publish";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Cola de posts programados del usuario en sesión (user_scheduled_posts).
// GET: lista los futuros 'scheduled'. DELETE: cancela uno. POST: publícalo ya.
// Todo verificando que la fila es del usuario.

export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const admin = createAdminClient();
  const ahora = new Date().toISOString();
  const { data: posts } = await admin
    .from("user_scheduled_posts")
    .select("id, publish_at, imagen_url, texto, red, cuenta_id")
    .eq("user_id", user.id).eq("estado", "scheduled").gt("publish_at", ahora)
    .order("publish_at", { ascending: true });

  const cuentaIds = Array.from(new Set((posts || []).map((p) => p.cuenta_id)));
  const nombres: Record<string, string> = {};
  if (cuentaIds.length) {
    const { data: cuentas } = await admin
      .from("user_social_accounts").select("id, etiqueta, ig_username").in("id", cuentaIds);
    for (const c of cuentas || []) nombres[c.id] = c.ig_username ? `@${c.ig_username}` : c.etiqueta;
  }

  const programados = (posts || []).map((p) => ({
    id: p.id,
    source: "user" as const,
    publish_at: p.publish_at,
    imagen_url: p.imagen_url,
    cuenta: nombres[p.cuenta_id] || "cuenta",
    red: p.red,
    manual: true,
    preview: String(p.texto || "").replace(/#[^\s#]+/g, "").replace(/\s+/g, " ").trim().slice(0, 120),
  }));
  return NextResponse.json({ programados });
}

export async function DELETE(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id } = await request.json().catch(() => ({})) as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });

  const admin = createAdminClient();
  // Borrado condicionado a que sea del usuario y siga 'scheduled'.
  const { data: borrado } = await admin
    .from("user_scheduled_posts").delete()
    .eq("id", id).eq("user_id", user.id).eq("estado", "scheduled")
    .select("id").maybeSingle();
  if (!borrado) return NextResponse.json({ error: "Ya no se puede cancelar (empezó a publicarse o no es tuya)." }, { status: 409 });
  return NextResponse.json({ ok: true });
}

// POST: publicar YA una programación del usuario (antes de su hora).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { id } = await request.json().catch(() => ({})) as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta el id." }, { status: 400 });

  const admin = createAdminClient();

  // Toma la fila (del usuario) y bloquéala para que el cron no la pise.
  const { data: locked } = await admin
    .from("user_scheduled_posts").update({ estado: "publishing", updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id).eq("estado", "scheduled")
    .select("*").maybeSingle();
  if (!locked) return NextResponse.json({ error: "Ya no se puede publicar (empezó a publicarse o no es tuya)." }, { status: 409 });

  const { data: cuenta } = await admin
    .from("user_social_accounts")
    .select("fb_page_id, ig_user_id, token_cifrado, activo")
    .eq("id", locked.cuenta_id).maybeSingle();
  if (!cuenta || !cuenta.activo) {
    await admin.from("user_scheduled_posts").update({ estado: "failed", ultimo_error: "cuenta no encontrada o inactiva", updated_at: new Date().toISOString() }).eq("id", id);
    return NextResponse.json({ error: "La cuenta ya no está disponible." }, { status: 400 });
  }

  const res = await publicarPieza(
    { fb_page_id: cuenta.fb_page_id, ig_user_id: cuenta.ig_user_id, token_cifrado: cuenta.token_cifrado },
    { texto: locked.texto, imagenUrl: locked.imagen_url, red: locked.red || "instagram" },
  );

  const quiereFb = (locked.red === "facebook" || locked.red === "ambas") && !!cuenta.fb_page_id;
  const quiereIg = (locked.red === "instagram" || locked.red === "ambas") && !!cuenta.ig_user_id;
  const completo = (!quiereFb || !!res.facebook?.ok) && (!quiereIg || !!res.instagram?.ok) && (quiereFb || quiereIg);

  const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (res.facebook?.ok) { upd.fb_post_id = res.facebook.id; upd.fb_post_url = res.facebook.url; }
  if (res.instagram?.ok) { upd.ig_post_id = res.instagram.id; upd.ig_post_url = res.instagram.url; }

  if (completo) {
    upd.estado = "published";
    upd.publicado_at = new Date().toISOString();
    await admin.from("user_scheduled_posts").update(upd).eq("id", id);
    const url = res.instagram?.url || res.facebook?.url;
    return NextResponse.json({ ok: true, url });
  }

  // Falló: vuelve a 'scheduled' para que el cron reintente, y devuelve el error.
  const err = res.facebook?.error || res.instagram?.error || "fallo desconocido";
  upd.estado = "scheduled";
  upd.ultimo_error = String(err).slice(0, 300);
  await admin.from("user_scheduled_posts").update(upd).eq("id", id);
  return NextResponse.json({ error: String(err).slice(0, 200) }, { status: 502 });
}
