import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { ANGULOS, generarRecomendacionAnuncio, type AnguloAnuncio, type ObjetivoAnuncio } from "@/lib/anuncios";
import { renderCreativoAnuncio, type FormatoAnuncio } from "@/lib/anunciosCreativo";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Modo anuncio (asistido, sin App Review): la app RECOMIENDA, el cliente DECIDE y
 * lanza a mano en "Promocionar" de Instagram/Meta.
 *
 * POST { accion: "recomendar", angulo, objetivo?, contexto? }
 *   → recomendación (3 variantes + público + presupuesto + nota) y el creativo 4:5
 *     de cada variante ya renderizado.
 * POST { accion: "creativo", angulo, variante: { titular, subtitulo, cta }, formato? }
 *   → vuelve a renderizar el creativo con lo que haya editado el cliente (4:5 o 9:16).
 */

const OBJETIVOS: ObjetivoAnuncio[] = ["trafico", "registros", "alcance"];
const FORMATOS: FormatoAnuncio[] = ["4:5", "9:16"];

function esAngulo(v: unknown): v is AnguloAnuncio {
  return typeof v === "string" && v in ANGULOS;
}

async function subir(userId: string, png: Buffer): Promise<string> {
  const admin = createAdminClient();
  // Prefijo banner- → la app lo trata como imagen final (sin editor de titular encima).
  const path = `${userId}/banner-anuncio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  const { error } = await admin.storage.from("post-images").upload(path, png, { contentType: "image/png", upsert: false });
  if (error) throw new Error(`storage: ${error.message}`);
  return admin.storage.from("post-images").getPublicUrl(path).data.publicUrl;
}

export async function POST(request: Request) {
  const { data: { user } } = await createClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const accion = body.accion ?? "recomendar";
  if (!esAngulo(body.angulo)) return NextResponse.json({ error: "Perfil de anuncio no válido" }, { status: 400 });
  const angulo = body.angulo;

  try {
    if (accion === "creativo") {
      const v = (body.variante ?? {}) as Record<string, unknown>;
      const titular = String(v.titular ?? "").trim().slice(0, 120);
      if (!titular) return NextResponse.json({ error: "Falta el titular" }, { status: 400 });
      const formato = FORMATOS.includes(body.formato as FormatoAnuncio) ? (body.formato as FormatoAnuncio) : "4:5";
      const png = await renderCreativoAnuncio({
        angulo,
        formato,
        variante: {
          titular,
          subtitulo: String(v.subtitulo ?? "").trim().slice(0, 140),
          cta: String(v.cta ?? "").trim().slice(0, 24),
        },
      });
      return NextResponse.json({ imagenUrl: await subir(user.id, png), formato });
    }

    if (accion !== "recomendar") return NextResponse.json({ error: "Acción no válida" }, { status: 400 });

    const objetivo = OBJETIVOS.includes(body.objetivo as ObjetivoAnuncio) ? (body.objetivo as ObjetivoAnuncio) : "trafico";
    const contexto = typeof body.contexto === "string" ? body.contexto.trim().slice(0, 400) : undefined;
    const rec = await generarRecomendacionAnuncio({ angulo, objetivo, contexto: contexto || undefined });

    const creativos = await Promise.all(
      rec.variantes.map(async (variante) => subir(user.id, await renderCreativoAnuncio({ angulo, variante, formato: "4:5", color: rec.color, destino: rec.destino }))),
    );

    return NextResponse.json({ recomendacion: rec, creativos });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error generando el anuncio" }, { status: 500 });
  }
}
