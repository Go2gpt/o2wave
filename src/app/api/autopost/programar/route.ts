import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAudit";
import { publishAtEnDia } from "@/lib/autopost/schedule";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Programación manual desde "Crear contenido" / "Días clave": encola una pieza en
// la MISMA cola de autopost (estado 'scheduled' + publish_at) que el cron horario
// /api/cron/autopost-publicar ya publica sola. Hora fija 08:00 (Madrid); el usuario
// solo elige el día y la cuenta. Solo admin (las cuentas de autopost son de Go2).

// GET → lista de cuentas activas para el desplegable (sin tokens).
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data } = await auth.admin
    .from("autopost_cuentas")
    .select("id, etiqueta, ig_username, fb_page_nombre, ig_user_id, fb_page_id, activo")
    .eq("activo", true)
    .order("created_at", { ascending: true });

  const cuentas = (data || []).map((c) => ({
    id: c.id,
    etiqueta: c.etiqueta,
    ig_username: c.ig_username,
    fb_page_nombre: c.fb_page_nombre,
    tiene_ig: !!c.ig_user_id,
    tiene_fb: !!c.fb_page_id,
  }));
  return NextResponse.json({ cuentas });
}

// POST → encola una pieza programada.
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { cuenta_social_id, ambas, fecha, texto, imagen_url } = await request.json() as {
    cuenta_social_id?: string; ambas?: boolean; fecha?: string; texto?: string; imagen_url?: string | null;
  };

  if (!texto || !texto.trim()) return NextResponse.json({ error: "Falta el texto." }, { status: 400 });
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
  if (!imagen_url) return NextResponse.json({ error: "Instagram requiere una imagen." }, { status: 400 });

  // No permitir programar un día ya pasado (comparado por día natural en Madrid).
  const hoyMadrid = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" }); // YYYY-MM-DD
  if (fecha < hoyMadrid) return NextResponse.json({ error: "Elige hoy o un día futuro." }, { status: 400 });

  // Cuentas destino del usuario (user_social_accounts: el MISMO desplegable que
  // "Publicar ahora"). 'ambas' = todas las conectadas del usuario; si no, la elegida.
  let sociales: { ig_user_id: string | null }[] = [];
  if (ambas) {
    const { data } = await auth.admin
      .from("user_social_accounts").select("ig_user_id").eq("user_id", auth.adminId);
    sociales = data || [];
  } else {
    if (!cuenta_social_id) return NextResponse.json({ error: "Falta la cuenta." }, { status: 400 });
    const { data: social } = await auth.admin
      .from("user_social_accounts").select("user_id, ig_user_id").eq("id", cuenta_social_id).maybeSingle();
    if (!social || social.user_id !== auth.adminId) return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
    sociales = [{ ig_user_id: social.ig_user_id }];
  }

  // Mapear a cuentas de autopost activas (mismo Instagram) para usar la cola del cron.
  const igIds = Array.from(new Set(sociales.map((s) => s.ig_user_id).filter((x): x is string => !!x)));
  if (igIds.length === 0) return NextResponse.json({ error: "Esta cuenta no tiene Instagram vinculado." }, { status: 400 });

  const { data: cuentasAuto } = await auth.admin
    .from("autopost_cuentas")
    .select("id, etiqueta, ig_username, perfil_publicacion")
    .in("ig_user_id", igIds).eq("activo", true);
  if (!cuentasAuto || cuentasAuto.length === 0) {
    return NextResponse.json({ error: "Esta cuenta no tiene publicación automática configurada todavía." }, { status: 400 });
  }

  const publishAt = publishAtEnDia(fecha, "08:00");
  const ahora = new Date().toISOString();
  const filas = cuentasAuto.map((c) => ({
    cuenta_id: c.id,
    estado: "scheduled",
    tipo: "manual",
    perfil_publicacion: c.perfil_publicacion ?? null,
    texto: texto.trim(),
    imagen_url: imagen_url ?? null,
    red: "instagram",
    publish_at: publishAt,
    aprobado_por: auth.adminId,
    aprobado_at: ahora,
  }));

  const { data: piezas, error } = await auth.admin.from("autopost_posts").insert(filas).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const nombres = cuentasAuto.map((c) => (c.ig_username ? `@${c.ig_username}` : c.etiqueta));
  return NextResponse.json({
    ok: true,
    n: piezas?.length ?? filas.length,
    publish_at: publishAt,
    cuenta: nombres.join(" y "),
  });
}
