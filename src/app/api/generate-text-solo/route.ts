import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { FEATURES, canUseFeature, isPlanActivo, puedeGenerarPostGratis, limitePostsMes, type PerfilGating } from "@/lib/plans";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Modo "Solo texto": el usuario da un título/motivo + (opcional) una foto, y la
// app genera el COPY en 3 idiomas (es/ca/en) y 4 tonos cada uno, analizando la
// imagen. A diferencia de generate-text, aquí el análisis de foto está abierto a
// todos (es el gancho del modo). Cuenta 1 uso de límite, no 12.

const IDIOMAS = ["es", "ca", "en"] as const;
type Idioma = (typeof IDIOMAS)[number];
const TONOS = ["Motivador", "Informativo", "Cercano", "Urgente"] as const;

const NOMBRE_IDIOMA: Record<string, string> = { es: "español castellano", ca: "catalán", en: "inglés" };
const INSTRUCCION_TILDES = `IMPORTANTE: respeta SIEMPRE las tildes y diacríticos del nombre de la entidad y del idioma. No escribas 'Fundacion', escribe 'Fundación'. La acentuación es parte de la identidad correcta.`;

function instruccionIdioma(idioma: Idioma): string {
  const nombre = NOMBRE_IDIOMA[idioma];
  return `IMPORTANTE: el idioma del contenido (texto y hashtags) debe ser ESTRICTAMENTE ${nombre}, con fraseo natural e idiomático de hablantes nativos. NO mezcles palabras de otros idiomas. Si el nombre de la entidad es inalterable, déjalo, pero el resto debe ser ${nombre} puro.`;
}
function reglaIdioma(idioma: Idioma): string {
  if (idioma === "ca") return "REGLA D'IDIOMA: Escriu en català perfecte, amb accents correctes i sense faltes.";
  if (idioma === "en") return "LANGUAGE RULE: Write in flawless English. No spelling or grammar mistakes.";
  return "REGLA DE IDIOMA: Escribe en español ibérico (España) perfecto, con tildes correctas y sin faltas.";
}

/** Parseo robusto: JSON directo o primer {...} del texto. */
function parseJSON(raw: string): unknown {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(cleaned); } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* noop */ } }
  }
  return null;
}

async function contarUsoGratis(supabase: SupabaseClient, p: (PerfilGating & { id: string }) | null) {
  if (!p || p.es_admin) return;
  const plan = p.plan_actual ?? "ong_pequena";
  if (FEATURES[plan]?.includes("posts_ilimitados")) return;
  await supabase.rpc("increment_posts_gratis", { p_user_id: p.id });
}

/** Normaliza la respuesta de Claude a { Motivador, Informativo, Cercano, Urgente }. */
function normalizarTonos(data: unknown): Record<string, string> | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const t of TONOS) {
    const v = o[t] ?? o[t.toLowerCase()];
    if (typeof v === "string" && v.trim()) out[t] = v.trim();
  }
  return Object.keys(out).length === TONOS.length ? out : null;
}

export async function POST(req: NextRequest) {
  try {
    // Entrada: multipart (payload JSON + imagen opcional) o JSON puro (sin foto).
    let body: Record<string, unknown> = {};
    let imagenBuf: Buffer | null = null;
    let imagenMime = "";
    const ctype = req.headers.get("content-type") || "";
    if (ctype.includes("multipart/form-data")) {
      const fd = await req.formData();
      const payload = fd.get("payload");
      if (typeof payload === "string") body = JSON.parse(payload);
      const f = fd.get("imagen");
      if (f instanceof File && f.size > 0) { imagenBuf = Buffer.from(await f.arrayBuffer()); imagenMime = f.type || ""; }
    } else {
      body = await req.json();
    }

    const nombreOrganizacion = String(body.nombreOrganizacion || "").trim();
    const tipoOrganizacion = String(body.tipoOrganizacion || "ong");
    const redSocial = String(body.redSocial || "Instagram");
    const tema = String(body.tema || "").trim();
    const incluirHashtags = body.incluirHashtags !== false;
    const incluirEmojis = body.incluirEmojis !== false;

    if (!tema && !imagenBuf) {
      return NextResponse.json({ error: "Escribe un título/motivo o sube una foto." }, { status: 400 });
    }

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "no_autenticado", mensaje: "Inicia sesión para generar contenido." }, { status: 401 });

    const { data: profile } = await supabase
      .from("profiles")
      .select("plan_actual, plan_estado, es_admin, posts_gratis_usados, sector, mision_valores, publico_objetivo, acepta_mencion_go2")
      .eq("id", user.id).single();

    const gating: PerfilGating = { plan_actual: profile?.plan_actual, plan_estado: profile?.plan_estado, es_admin: profile?.es_admin, posts_gratis_usados: profile?.posts_gratis_usados };
    const perfilGating = { ...gating, id: user.id };

    if (!isPlanActivo(gating)) {
      return NextResponse.json({ error: "plan_suspendido", mensaje: "Tu suscripción tiene un pago pendiente. Actualiza tu método de pago para seguir generando contenido." }, { status: 402 });
    }
    const featRed = redSocial.toLowerCase();
    if (!canUseFeature(gating, featRed)) {
      return NextResponse.json({ error: "feature_no_disponible", mensaje: `${redSocial} no está disponible en tu plan. Mejora tu plan para usarlo.`, feature: featRed }, { status: 403 });
    }
    if (!puedeGenerarPostGratis(gating)) {
      const limite = limitePostsMes(gating);
      return NextResponse.json({ error: "limite_gratis_alcanzado", mensaje: `Has alcanzado el límite de tu plan (${limite} posts/mes). Mejora tu plan para seguir generando.` }, { status: 429 });
    }

    // Normaliza HEIC/HEIF → JPEG (Claude no acepta HEIC).
    if (imagenBuf) {
      const ascii = imagenBuf.toString("ascii", 4, 12).toLowerCase();
      if (imagenMime === "image/heic" || imagenMime === "image/heif" || (imagenBuf.toString("ascii", 4, 8) === "ftyp" && /heic|heif|mif1|hev/.test(ascii))) {
        try {
          const heicConvert = (await import("heic-convert")).default as unknown as (o: { buffer: Buffer; format: "JPEG"; quality: number }) => Promise<ArrayBuffer>;
          imagenBuf = Buffer.from(await heicConvert({ buffer: imagenBuf, format: "JPEG", quality: 0.9 }));
          imagenMime = "image/jpeg";
        } catch {
          return NextResponse.json({ error: "No pudimos leer tu foto HEIC. Usa JPEG o PNG." }, { status: 400 });
        }
      }
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(imagenMime)) {
        return NextResponse.json({ error: "Formato de imagen no válido (usa JPEG, PNG o HEIC)." }, { status: 400 });
      }
    }

    const contextoUsuario = [
      profile?.sector && `Sector: ${profile.sector}`,
      profile?.mision_valores && `Misión: ${profile.mision_valores}`,
      profile?.publico_objetivo && `Público objetivo: ${profile.publico_objetivo}`,
    ].filter(Boolean).join("\n");
    const bloqueMencion = profile?.acepta_mencion_go2
      ? `\nAl final de cada post, añade una mención discreta tipo "Contenido creado con o2Wave, de la asociación @generacion-o2", natural y sin alterar el mensaje principal.`
      : "";

    const reglasRed =
      redSocial === "Instagram" ? "Máximo 150 palabras, impacto visual."
      : redSocial === "Facebook" ? "Hasta 200 palabras, narrativo."
      : redSocial === "X" ? "MÁXIMO 280 caracteres en total (hashtags incluidos). Directo, con gancho. 1-2 hashtags o ninguno."
      : redSocial === "LinkedIn" ? "700-1500 caracteres, registro profesional, gancho inicial, 3-5 hashtags no genéricos."
      : redSocial === "WhatsApp" ? "Máximo 80 palabras, conversacional, SIN hashtags ni #."
      : "Máximo 150 palabras.";
    const esWhatsApp = redSocial === "WhatsApp";

    const bloqueVision = imagenBuf
      ? `\nTienes una FOTO adjunta. Analízala con atención (qué se ve: personas, objetos, ambiente, texto visible, detalles relevantes) y escribe cada post de forma COHERENTE con la imagen${tema ? `, combinándola con este ángulo del usuario: "${tema}".` : ". El usuario no ha dado tema: infiérelo de la foto."}\n`
      : "";

    // Una llamada por idioma; cada una devuelve las 4 variantes de tono (JSON).
    const generarIdioma = async (idioma: Idioma): Promise<[Idioma, Record<string, string> | null]> => {
      const system = `Eres un experto en comunicación para el tercer sector y PYMEs. Generas copys auténticos, directos y listos para publicar en redes.
Respondes SIEMPRE y ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, sin markdown.
${INSTRUCCION_TILDES}
${instruccionIdioma(idioma)}
${reglaIdioma(idioma)}`;

      const prompt = `Escribe el texto de una publicación para ${redSocial} de "${nombreOrganizacion || "la organización"}" (${tipoOrganizacion}).
${tema ? `Tema / motivo: ${tema}\n` : ""}${contextoUsuario ? `\nCONTEXTO DE LA ENTIDAD:\n${contextoUsuario}\n` : ""}${bloqueVision}
Formato de red: ${reglasRed}
${(esWhatsApp || !incluirHashtags) ? "❌ Sin hashtags" : "✅ Con hashtags relevantes"} | ${incluirEmojis ? "✅ Con emojis con moderación" : "❌ Sin emojis"}${bloqueMencion}

Genera CUATRO versiones del MISMO post, una por cada TONO, todas en ${NOMBRE_IDIOMA[idioma]} y coherentes con la foto si la hay:
- "Motivador": inspirador, que anima a actuar.
- "Informativo": claro y con datos, divulgativo.
- "Cercano": conversacional, cálido, como hablando a la comunidad.
- "Urgente": con sensación de oportunidad o llamada a la acción inmediata.

Devuelve EXACTAMENTE este JSON (cada valor es el post completo, listo para publicar):
{"Motivador":"...","Informativo":"...","Cercano":"...","Urgente":"..."}`;

      const userContent = imagenBuf
        ? [
            { type: "image" as const, source: { type: "base64" as const, media_type: imagenMime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: imagenBuf.toString("base64") } },
            { type: "text" as const, text: prompt },
          ]
        : prompt;

      const res = await client.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 2200,
        system,
        messages: [{ role: "user", content: userContent }],
      });
      const raw = res.content[0]?.type === "text" ? res.content[0].text : "";
      return [idioma, normalizarTonos(parseJSON(raw))];
    };

    const resultados = await Promise.all(IDIOMAS.map((i) => generarIdioma(i)));
    const variantes: Record<string, Record<string, string>> = {};
    for (const [idioma, tonos] of resultados) {
      if (tonos) variantes[idioma] = tonos;
    }
    if (!Object.keys(variantes).length) {
      return NextResponse.json({ error: "No se pudo generar el texto. Inténtalo de nuevo." }, { status: 502 });
    }

    await contarUsoGratis(supabase, perfilGating);
    return NextResponse.json({ variantes });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error desconocido";
    return NextResponse.json({ error: `Error generando texto: ${msg}` }, { status: 500 });
  }
}
