import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { descifrarToken } from "@/lib/crypto-tokens";
import { META_GRAPH } from "@/lib/meta/config";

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

interface GraphPage {
  id: string;
  name: string;
  followers_count?: number;
  fan_count?: number;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { username?: string; followers_count?: number; profile_picture_url?: string };
  posts?: { data?: Array<{ message?: string; created_time?: string; full_picture?: string }> };
}

// Lee de la Graph API la identidad y el contenido de una Página pendiente de
// conectar (nombre, ID, foto, seguidores, IG vinculado y última publicación).
// Esto DEMUESTRA el uso de pages_read_engagement dentro de la propia app (lo que
// el App Review de Meta pedía ver). Usa el page token (descifrado) de la fila
// pendiente del usuario en sesión; el token nunca sale al cliente.
export async function GET(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const fbPageId = request.nextUrl.searchParams.get("fb_page_id");
  if (!fbPageId) return NextResponse.json({ error: "Falta fb_page_id" }, { status: 400 });

  const admin = createAdminClient();
  const { data: pend } = await admin
    .from("meta_oauth_pending").select("paginas").eq("user_id", user.id).maybeSingle();
  const paginas = (pend?.paginas as PendPagina[] | undefined) || [];
  const p = paginas.find((x) => x.fb_page_id === fbPageId);
  if (!p) return NextResponse.json({ error: "Página no encontrada" }, { status: 404 });

  let token: string;
  try { token = descifrarToken(p.token_cifrado); }
  catch { return NextResponse.json({ error: "Token inválido" }, { status: 500 }); }

  const fields =
    "id,name,followers_count,fan_count,picture.type(large){url}," +
    "instagram_business_account{username,followers_count,profile_picture_url}," +
    "posts.limit(1){message,created_time,full_picture}";

  try {
    const url = `${META_GRAPH}/${fbPageId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { cache: "no-store" });
    const g = (await res.json()) as GraphPage & { error?: { message?: string } };
    if (!res.ok || g.error) throw new Error(g.error?.message || `Graph error ${res.status}`);

    const post = g.posts?.data?.[0];
    return NextResponse.json({
      fb_page_id: g.id,
      fb_page_nombre: g.name,
      foto_url: g.picture?.data?.url || null,
      seguidores: g.followers_count ?? g.fan_count ?? null,
      ig_username: g.instagram_business_account?.username || p.ig_username || null,
      ig_seguidores: g.instagram_business_account?.followers_count ?? null,
      ig_foto_url: g.instagram_business_account?.profile_picture_url || null,
      ultimo_post: post
        ? { mensaje: post.message || null, fecha: post.created_time || null, imagen: post.full_picture || null }
        : null,
    });
  } catch (e) {
    console.error("pagina-detalle:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No se pudo leer la Página desde Meta" }, { status: 502 });
  }
}
