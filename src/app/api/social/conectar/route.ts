import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface PendPagina {
  fb_page_id: string;
  fb_page_nombre: string;
  ig_user_id: string | null;
  ig_username: string | null;
  token_cifrado: string;
  token_expira_at: string | null;
}

// Conecta la Página ELEGIDA por el usuario (de las pendientes del OAuth) a
// user_social_accounts, para publicar en ella server-side. Mueve la fila desde
// meta_oauth_pending: inserta/actualiza en user_social_accounts y quita esa
// Página de las pendientes (borra la fila pendiente si no quedan más). El token
// ya viene cifrado desde el callback; nunca pasa por el cliente.
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { fb_page_id } = (await request.json()) as { fb_page_id?: string };
  if (!fb_page_id) return NextResponse.json({ error: "Falta fb_page_id" }, { status: 400 });

  const admin = createAdminClient();
  const { data: pend } = await admin
    .from("meta_oauth_pending").select("paginas").eq("user_id", user.id).maybeSingle();
  const paginas = (pend?.paginas as PendPagina[] | undefined) || [];
  const p = paginas.find((x) => x.fb_page_id === fb_page_id);
  if (!p) return NextResponse.json({ error: "Página no encontrada o sesión caducada" }, { status: 404 });

  // ¿Primera cuenta del usuario? → predeterminada.
  const { count } = await admin.from("user_social_accounts")
    .select("id", { count: "exact", head: true }).eq("user_id", user.id);
  const esPrimera = (count ?? 0) === 0;

  const fila = {
    user_id: user.id,
    etiqueta: p.ig_username || p.fb_page_nombre,
    red: "meta",
    fb_page_id: p.fb_page_id,
    fb_page_nombre: p.fb_page_nombre,
    ig_user_id: p.ig_user_id,
    ig_username: p.ig_username,
    token_cifrado: p.token_cifrado,
    token_expira_at: p.token_expira_at,
    activo: true,
    updated_at: new Date().toISOString(),
  };

  const { data: existe } = await admin.from("user_social_accounts")
    .select("id").eq("user_id", user.id).eq("fb_page_id", p.fb_page_id).maybeSingle();
  if (existe) {
    const { error } = await admin.from("user_social_accounts").update(fila).eq("id", (existe as { id: string }).id);
    if (error) { console.error("conectar update:", error.message); return NextResponse.json({ error: "No se pudo conectar" }, { status: 500 }); }
  } else {
    const { error } = await admin.from("user_social_accounts").insert({ ...fila, es_predeterminada: esPrimera });
    if (error) { console.error("conectar insert:", error.message); return NextResponse.json({ error: "No se pudo conectar" }, { status: 500 }); }
  }

  // Quita esa Página de las pendientes.
  const restantesArr = paginas.filter((x) => x.fb_page_id !== fb_page_id);
  if (restantesArr.length) {
    await admin.from("meta_oauth_pending").update({ paginas: restantesArr }).eq("user_id", user.id);
  } else {
    await admin.from("meta_oauth_pending").delete().eq("user_id", user.id);
  }

  return NextResponse.json({ ok: true, restantes: restantesArr.length });
}
