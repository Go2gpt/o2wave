import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { publicacionDirectaHabilitada, esAdmin } from "@/lib/flags";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CuentaOpt = { id: string; etiqueta: string; ig_username: string | null; es_predeterminada: boolean };

// Lista las cuentas sociales conectadas del usuario en sesión (para el selector
// de publicación). Sin token. RLS ya limita a las propias, pero filtramos igual.
// Para ADMINS reales añade también las cuentas del SISTEMA (autopost de Go2),
// que siempre están conectadas, con id prefijado "autopost:" (ver publicar/programar).
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  // Publicación directa aún no abierta a todos (pendiente App Review de Meta):
  // solo admins. Los demás no ven la función (no un botón que fallaría).
  const habilitado = await publicacionDirectaHabilitada(supabase, user.id);
  if (!habilitado) return NextResponse.json({ habilitado: false, cuentas: [] });

  const { data: propias } = await supabase
    .from("user_social_accounts")
    .select("id, etiqueta, ig_username, ig_user_id, es_predeterminada")
    .eq("user_id", user.id).eq("activo", true)
    .order("es_predeterminada", { ascending: false }).order("created_at", { ascending: true });

  const cuentas: CuentaOpt[] = (propias || []).map((c) => ({
    id: c.id, etiqueta: c.etiqueta, ig_username: c.ig_username, es_predeterminada: c.es_predeterminada,
  }));

  // Admins reales: añadimos las cuentas del sistema (autopost de Go2), para poder
  // publicar en ellas sin reconectar. Deduplicamos por Instagram (ig_user_id)
  // para no repetir una cuenta que el admin ya tenga conectada como propia.
  if (await esAdmin(supabase, user.id)) {
    const igPropias = new Set((propias || []).map((c) => c.ig_user_id).filter(Boolean));
    const admin = createAdminClient();
    const { data: sistema } = await admin
      .from("autopost_cuentas")
      .select("id, etiqueta, ig_username, ig_user_id, activo")
      .eq("activo", true)
      .order("etiqueta", { ascending: true });
    for (const a of sistema || []) {
      if (a.ig_user_id && igPropias.has(a.ig_user_id)) continue; // ya está como propia
      cuentas.push({ id: `autopost:${a.id}`, etiqueta: a.etiqueta, ig_username: a.ig_username, es_predeterminada: false });
    }
  }

  return NextResponse.json({ habilitado: true, cuentas });
}
