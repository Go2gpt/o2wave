import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import BackLink from "@/components/BackLink";
import AnunciosCliente from "./AnunciosCliente";

export const dynamic = "force-dynamic";

/** Modo anuncio (asistido): la app recomienda, el cliente decide y lanza en "Promocionar". */
export default async function AnunciosPage() {
  const { data: { session } } = await createClient().auth.getSession();
  if (!session) redirect("/welcome");

  return (
    <div className="max-w-lg mx-auto">
      <div className="px-5 pt-8 pb-1">
        <BackLink href="/dashboard">Inicio</BackLink>
      </div>
      <div className="px-5 pb-4">
        <h1 className="text-xl font-bold text-gray-900">Modo anuncio</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Te preparamos el anuncio de pago: creativo, texto, público y presupuesto. Tú decides y lo lanzas.
        </p>
      </div>
      <AnunciosCliente />
    </div>
  );
}
