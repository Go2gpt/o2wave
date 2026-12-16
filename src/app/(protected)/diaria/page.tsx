import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { canUseFeature } from "@/lib/plans";
import { fechasHoyManana, caducarPasadas, leerPiezas } from "@/lib/diaria";
import DiariaClient from "./diaria-client";

export const dynamic = "force-dynamic";

// Generador diario "hoy + mañana". Lee (sin generar) las piezas activas; la
// generación pesada la dispara el usuario con el botón o el cron diario.
export default async function DiariaPage() {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) redirect("/welcome");

  const { data: profile } = await supabase
    .from("profiles").select("*").eq("id", session.user.id).single();
  if (!canUseFeature(profile, "pack_semanal")) redirect("/plans");

  const admin = createAdminClient();
  const { hoy, manana } = fechasHoyManana();
  await caducarPasadas(admin, session.user.id, hoy);
  const piezas = await leerPiezas(admin, session.user.id, [hoy, manana]);

  return (
    <DiariaClient
      hoy={hoy}
      manana={manana}
      piezasIniciales={piezas}
      activo={!!profile?.pack_semanal_activo}
    />
  );
}
