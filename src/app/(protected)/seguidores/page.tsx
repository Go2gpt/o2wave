import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import BackLink from "@/components/BackLink";
import FollowersDashboard from "@/components/FollowersDashboard";
import { obtenerSeguidores } from "@/lib/followers";

export const dynamic = "force-dynamic";

export default async function SeguidoresPage() {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) redirect("/welcome");

  const { data: profile } = await supabase
    .from("profiles").select("es_admin").eq("id", session.user.id).single();

  const cuentas = await obtenerSeguidores({ esAdmin: !!profile?.es_admin, userId: session.user.id });

  return (
    <div className="max-w-lg mx-auto px-5 py-6">
      <BackLink href="/dashboard">Volver</BackLink>
      <div className="mt-2 mb-5">
        <h1 className="text-xl font-bold text-gray-900">Tus seguidores</h1>
        <p className="text-sm text-gray-500 mt-0.5">Cómo crece tu comunidad, día a día.</p>
      </div>
      <FollowersDashboard cuentas={cuentas} />
    </div>
  );
}
