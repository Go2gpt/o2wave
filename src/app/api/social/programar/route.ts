import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { publicacionDirectaHabilitada, esAdmin } from "@/lib/flags";
import { publishAtEnDia } from "@/lib/autopost/schedule";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Programa un post (día elegido, 08:00 Madrid) en la(s) cuenta(s) conectada(s)
// del usuario. Enruta por cuenta:
//   - si la cuenta tiene publicación automática de Go2 (autopost_cuenta con el
//     mismo Instagram) → encola en autopost_posts (sistema de siempre, intacto).
//   - si no (cuenta de usuario normal) → encola en user_scheduled_posts, que
//     publica el cron /api/cron/social-publicar.
// Gated por publicacionDirectaHabilitada (cerrado al público hasta App Review).
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!(await publicacionDirectaHabilitada(supabase, user.id))) {
    return NextResponse.json({ error: "Función no disponible todavía." }, { status: 403 });
  }

  const { cuenta_social_id, ambas, fecha, texto, imagen_url } = await request.json() as {
    cuenta_social_id?: string; ambas?: boolean; fecha?: string; texto?: string; imagen_url?: string | null;
  };

  if (!texto || !texto.trim()) return NextResponse.json({ error: "Falta el texto." }, { status: 400 });
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
  if (!imagen_url) return NextResponse.json({ error: "Instagram requiere una imagen." }, { status: 400 });
  const hoyMadrid = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
  if (fecha < hoyMadrid) return NextResponse.json({ error: "Elige hoy o un día futuro." }, { status: 400 });

  const admin = createAdminClient();
  const userId = user.id;

  // Cuentas destino. Las propias (user_social_accounts) y, para admins reales,
  // también las del SISTEMA (autopost de Go2) con id prefijado "autopost:".
  type Cuenta = {
    id: string; etiqueta: string; ig_username: string | null; ig_user_id: string | null;
    // Si la cuenta ES del sistema (autopost), referencia directa para encolar.
    auto?: { id: string; perfil_publicacion: unknown };
  };

  // Cuentas del sistema (autopost de Go2), solo para admins reales.
  async function cargarSistema(): Promise<Cuenta[]> {
    if (!(await esAdmin(supabase, userId))) return [];
    const { data } = await admin.from("autopost_cuentas")
      .select("id, etiqueta, ig_username, ig_user_id, perfil_publicacion, activo")
      .eq("activo", true);
    return (data || []).map((a) => ({
      id: `autopost:${a.id}`, etiqueta: a.etiqueta, ig_username: a.ig_username, ig_user_id: a.ig_user_id,
      auto: { id: a.id, perfil_publicacion: a.perfil_publicacion },
    }));
  }

  let cuentas: Cuenta[] = [];
  if (ambas) {
    const { data } = await admin.from("user_social_accounts")
      .select("id, etiqueta, ig_username, ig_user_id")
      .eq("user_id", userId).eq("activo", true);
    const propias: Cuenta[] = data || [];
    const igPropias = new Set(propias.map((c) => c.ig_user_id).filter(Boolean));
    // Añade las del sistema que el admin no tenga ya como propia (dedupe por IG).
    const sistema = (await cargarSistema()).filter((s) => !s.ig_user_id || !igPropias.has(s.ig_user_id));
    cuentas = [...propias, ...sistema];
  } else {
    if (!cuenta_social_id) return NextResponse.json({ error: "Falta la cuenta." }, { status: 400 });
    if (cuenta_social_id.startsWith("autopost:")) {
      const found = (await cargarSistema()).find((s) => s.id === cuenta_social_id);
      if (!found) return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
      cuentas = [found];
    } else {
      const { data } = await admin.from("user_social_accounts")
        .select("id, user_id, etiqueta, ig_username, ig_user_id")
        .eq("id", cuenta_social_id).maybeSingle();
      if (!data || data.user_id !== userId) return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
      cuentas = [data];
    }
  }
  if (cuentas.length === 0) return NextResponse.json({ error: "No tienes cuentas conectadas." }, { status: 400 });

  const publishAt = publishAtEnDia(fecha, "08:00");
  const ahora = new Date().toISOString();

  // ¿Alguna cuenta tiene autopost de Go2? (mismo Instagram, activa).
  const igIds = Array.from(new Set(cuentas.map((c) => c.ig_user_id).filter((x): x is string => !!x)));
  const autoPorIg: Record<string, { id: string; etiqueta: string; ig_username: string | null; perfil_publicacion: unknown }> = {};
  if (igIds.length) {
    const { data: autos } = await admin.from("autopost_cuentas")
      .select("id, etiqueta, ig_username, ig_user_id, perfil_publicacion")
      .in("ig_user_id", igIds).eq("activo", true);
    for (const a of autos || []) if (a.ig_user_id) autoPorIg[a.ig_user_id] = a;
  }

  const nombres: string[] = [];
  let n = 0;

  for (const c of cuentas) {
    if (!c.ig_user_id) continue; // sin Instagram vinculado no se puede programar
    nombres.push(c.ig_username ? `@${c.ig_username}` : c.etiqueta);

    const auto = c.auto ?? autoPorIg[c.ig_user_id];
    if (auto) {
      // Cuenta de Go2: cola de autopost (sistema de siempre, intacto).
      const { error } = await admin.from("autopost_posts").insert({
        cuenta_id: auto.id,
        estado: "scheduled",
        tipo: "manual",
        perfil_publicacion: auto.perfil_publicacion ?? null,
        texto: texto.trim(),
        imagen_url: imagen_url ?? null,
        red: "instagram",
        publish_at: publishAt,
        aprobado_por: user.id,
        aprobado_at: ahora,
      });
      if (error) { console.error("programar autopost:", error.message); return NextResponse.json({ error: error.message }, { status: 500 }); }
    } else {
      // Cuenta de usuario: cola propia.
      const { error } = await admin.from("user_scheduled_posts").insert({
        user_id: user.id,
        cuenta_id: c.id,
        texto: texto.trim(),
        imagen_url: imagen_url ?? null,
        red: "instagram",
        publish_at: publishAt,
        estado: "scheduled",
      });
      if (error) { console.error("programar user:", error.message); return NextResponse.json({ error: error.message }, { status: 500 }); }
    }
    n++;
  }

  if (n === 0) return NextResponse.json({ error: "Esta cuenta no tiene Instagram vinculado." }, { status: 400 });

  return NextResponse.json({ ok: true, n, publish_at: publishAt, cuenta: nombres.join(" y ") });
}
