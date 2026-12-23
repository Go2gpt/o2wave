import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { ANGULOS, generarRecomendacionAnuncio, generarRecomendacionAnuncioConFoto, type AnguloAnuncio, type ObjetivoAnuncio, type MimeImagenAnuncio } from "@/lib/anuncios";
import { renderCreativoAnuncio, type FormatoAnuncio } from "@/lib/anunciosCreativo";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Modo anuncio (asistido, sin App Review): la app RECOMIENDA, el cliente DECIDE y
 * lanza a mano en "Promocionar" de Instagram/Meta.
 *
 * POST { accion: "recomendar", angulo, objetivo?, contexto? }  (JSON)
 *   → recomendación (3 variantes + público + presupuesto + nota) y el creativo 4:5
 *     tipográfico de cada variante ya renderizado.
 * POST multipart { payload: {accion:"recomendar", angulo, objetivo?, contexto?}, imagen }
 *   → igual, pero la IA OBSERVA la foto subida y escribe los textos acordes; el
 *     creativo de cada variante es la propia foto del cliente.
 * POST { accion: "creativo", angulo, variante: { titular, subtitulo, cta }, formato? }
 *   → vuelve a renderizar el creativo tipográfico con lo que haya editado el cliente.
 */

const OBJETIVOS: ObjetivoAnuncio[] = ["trafico", "registros", "alcance"];
const FORMATOS: FormatoAnuncio[] = ["4:5", "9:16"];
const MIMES_FOTO: MimeImagenAnuncio[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const EXT_POR_MIME: Record<MimeImagenAnuncio, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

function esAngulo(v: unknown): v is AnguloAnuncio {
  return typeof v === "string" && v in ANGULOS;
}

/** Sube un PNG generado (banner tipográfico). */
async function subir(userId: string, png: Buffer): Promise<string> {
  return subirBytes(userId, png, "image/png", "png", "banner-anuncio");
}

/** Sube bytes de imagen con su tipo real (p.ej. la foto propia del cliente). */
async function subirBytes(userId: string, bytes: Buffer, contentType: string, ext: string, prefijo: string): Promise<string> {
  const admin = createAdminClient();
  const path = `${userId}/${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await admin.storage.from("post-images").upload(path, bytes, { contentType, upsert: false });
  if (error) throw new Error(`storage: ${error.message}`);
  return admin.storage.from("post-images").getPublicUrl(path).data.publicUrl;
}

export async function POST(request: Request) {
  const { data: { user } } = await createClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  // Acepta JSON (normal) o multipart (trae una foto propia para el anuncio).
  const ct = request.headers.get("content-type") || "";
  let body: Record<string, unknown> = {};
  let fotoBuf: Buffer | null = null;
  let fotoMime = "";
  if (ct.includes("multipart/form-data")) {
    const fd = await request.formData();
    const payload = fd.get("payload");
    body = JSON.parse(typeof payload === "string" ? payload : "{}") as Record<string, unknown>;
    const f = fd.get("imagen");
    if (f instanceof File) { fotoBuf = Buffer.from(await f.arrayBuffer()); fotoMime = f.type || ""; }
  } else {
    body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  }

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

    // --- Camino con foto propia: la IA mira la foto, el creativo es la foto ---
    if (fotoBuf) {
      // Convierte HEIC/HEIF (fotos de iPhone) a JPEG.
      const ascii = fotoBuf.toString("ascii", 4, 12).toLowerCase();
      if (fotoMime === "image/heic" || fotoMime === "image/heif" || (fotoBuf.toString("ascii", 4, 8) === "ftyp" && /heic|heif|mif1|hev/.test(ascii))) {
        const heicConvert = (await import("heic-convert")).default;
        fotoBuf = Buffer.from(await heicConvert({ buffer: fotoBuf, format: "JPEG", quality: 0.9 }));
        fotoMime = "image/jpeg";
      }
      if (!MIMES_FOTO.includes(fotoMime as MimeImagenAnuncio)) {
        return NextResponse.json({ error: "Formato de imagen no válido (usa JPEG, PNG, WEBP o HEIC)." }, { status: 400 });
      }
      if (fotoBuf.length > 10 * 1024 * 1024) {
        return NextResponse.json({ error: "La foto supera el límite de 10 MB." }, { status: 400 });
      }
      const mime = fotoMime as MimeImagenAnuncio;
      const [rec, fotoUrl] = await Promise.all([
        generarRecomendacionAnuncioConFoto({ angulo, objetivo, contexto: contexto || undefined, imagenBase64: fotoBuf.toString("base64"), imagenMime: mime }),
        subirBytes(user.id, fotoBuf, mime, EXT_POR_MIME[mime], "foto-anuncio"),
      ]);
      // El creativo de cada variante es la foto del cliente (misma imagen, textos distintos).
      const creativos = rec.variantes.map(() => fotoUrl);
      return NextResponse.json({ recomendacion: rec, creativos, esFoto: true });
    }

    // --- Camino normal: banner tipográfico generado ---
    const rec = await generarRecomendacionAnuncio({ angulo, objetivo, contexto: contexto || undefined });
    const creativos = await Promise.all(
      rec.variantes.map(async (variante) => subir(user.id, await renderCreativoAnuncio({ angulo, variante, formato: "4:5", color: rec.color, destino: rec.destino }))),
    );
    return NextResponse.json({ recomendacion: rec, creativos });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error generando el anuncio" }, { status: 500 });
  }
}
