import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// La pantalla "Envío automático" se sustituyó por el generador diario (hoy y
// mañana): si el usuario lo tiene activo, va a /diaria; si no, a /perfil para
// activarlo. Mantenemos la ruta como redirect para no romper enlaces.
export default async function SendPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/welcome");

  const { data: profile } = await supabase
    .from("profiles").select("pack_semanal_activo").eq("id", user.id).single();

  redirect(profile?.pack_semanal_activo ? "/diaria" : "/perfil");
}
