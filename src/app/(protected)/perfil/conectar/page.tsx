import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { publicacionDirectaHabilitada } from "@/lib/flags";
import SeleccionarPagina, { type PaginaPendiente } from "./seleccionar-pagina";

export const dynamic = "force-dynamic";

// Pantalla "Elige la Página a conectar". Tras el OAuth de Meta, el callback deja
// las Páginas que administra el usuario en meta_oauth_pending. Aquí se muestran
// (nombre + ID) para que el usuario elija UNA, vea su contenido y la conecte.
// Demuestra pages_show_list (lista + selección en la app) y encamina a
// pages_read_engagement (detalle) para el App Review de Meta.
export default async function ConectarPaginaPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Gate: igual que el resto del flujo de publicación directa (admin / review /
  // flag global). Si no está habilitado, no debería haber llegado aquí.
  if (!(await publicacionDirectaHabilitada(supabase, user.id))) redirect("/perfil");

  // Las Páginas pendientes se leen server-side con service role (RLS bloqueado).
  // NUNCA se envía el token al cliente: solo columnas de display.
  const admin = createAdminClient();
  const { data: pend } = await admin
    .from("meta_oauth_pending").select("paginas").eq("user_id", user.id).maybeSingle();

  const paginasRaw = (pend?.paginas as Array<Record<string, unknown>> | undefined) || [];
  if (!paginasRaw.length) redirect("/perfil");

  const paginas: PaginaPendiente[] = paginasRaw.map((p) => ({
    fb_page_id: String(p.fb_page_id || ""),
    fb_page_nombre: String(p.fb_page_nombre || ""),
    ig_username: (p.ig_username as string) || null,
    ig_user_id: (p.ig_user_id as string) || null,
  }));

  return <SeleccionarPagina paginas={paginas} />;
}
