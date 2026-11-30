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

  const { cuenta_social_id, fecha, texto, imagen_url } = await request.json() as {
    cuenta_social_id?: string; fecha?: string; texto?: string; imagen_url?: string | null;
  };

  if (!cuenta_social_id) return NextResponse.json({ error: "Falta la cuenta." }, { status: 400 });
  if (!texto || !texto.trim()) return NextResponse.json({ error: "Falta el texto." }, { status: 400 });
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });

  // No permitir programar un día ya pasado (comparado por día natural en Madrid).
  const hoyMadrid = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" }); // YYYY-MM-DD
  if (fecha < hoyMadrid) return NextResponse.json({ error: "Elige hoy o un día futuro." }, { status: 400 });

  // La cuenta elegida es la del usuario (user_social_accounts, el MISMO desplegable
  // que "Publicar ahora"). La mapeamos a su cuenta de autopost (mismo Instagram)
  // para encolar en la cola de publicación que el cron ya gestiona.
  const { data: social } = await auth.admin
    .from("user_social_accounts").select("user_id, ig_user_id").eq("id", cuenta_social_id).maybeSingle();
  if (!social || social.user_id !== auth.adminId) return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
  if (!social.ig_user_id) return NextResponse.json({ error: "Esta cuenta no tiene Instagram vinculado." }, { status: 400 });

  const { data: cuenta } = await auth.admin
    .from("autopost_cuentas")
    .select("id, etiqueta, ig_username, perfil_publicacion, activo")
    .eq("ig_user_id", social.ig_user_id).eq("activo", true).maybeSingle();
  if (!cuenta) return NextResponse.json({ error: "Esta cuenta no tiene publicación automática configurada todavía." }, { status: 400 });

  // Instagram exige imagen.
  if (!imagen_url) return NextResponse.json({ error: "Instagram requiere una imagen." }, { status: 400 });

  const publishAt = publishAtEnDia(fecha, "08:00");

  const { data: pieza, error } = await auth.admin.from("autopost_posts").insert({
    cuenta_id: cuenta.id,
    estado: "scheduled",
    tipo: "manual",
    perfil_publicacion: cuenta.perfil_publicacion ?? null,
    texto: texto.trim(),
    imagen_url: imagen_url ?? null,
    red: "instagram",
    publish_at: publishAt,
    aprobado_por: auth.adminId,
    aprobado_at: new Date().toISOString(),
  }).select("id").single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    pieza_id: pieza.id,
    publish_at: publishAt,
    cuenta: cuenta.ig_username ? `@${cuenta.ig_username}` : cuenta.etiqueta,
  });
}
