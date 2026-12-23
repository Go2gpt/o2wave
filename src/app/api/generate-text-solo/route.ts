import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase-server";
import { FEATURES, canUseFeature, isPlanActivo, puedeGenerarPostGratis, limitePostsMes, type PerfilGating } from "@/lib/plans";
import { resolverDemoPerfil, rolDemoTexto } from "@/lib/perfilDemo";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Modo "Solo texto": el usuario sube una foto + un título/motivo, elige TONO e
// IDIOMA, y se genera UNA sola versión del copy analizando la imagen. Las demás
// versiones (otro tono/idioma) se piden bajo demanda desde el resultado, por lo
// que aquí se genera exactamente lo pedido (barato). En la primera generación
// (primera=true) se extrae además una breve DESCRIPCIÓN de la foto para reusarla
// luego sin volver a subir la imagen. El análisis de foto está abierto a todos
// en este modo. Solo la primera generación cuenta 1 uso de límite.

type Idioma = "es" | "ca" | "en";
const NOMBRE_IDIOMA: Record<string, string> = { es: "español castellano", ca: "catalán", en: "inglés" };
const TONOS = ["Motivador", "Informativo", "Cercano", "Urgente"];
const INSTRUCCION_TILDES = `IMPORTANTE: respeta SIEMPRE las tildes y diacríticos del nombre de la entidad y del idioma. No escribas 'Fundacion', escribe 'Fundación'.`;

function instruccionIdioma(idioma: Idioma): string {
  const nombre = NOMBRE_IDIOMA[idioma];
  return `IMPORTANTE: el idioma del contenido (texto y hashtags) debe ser ESTRICTAMENTE ${nombre}, con fraseo natural e idiomático de hablantes nativos. NO mezcles palabras de otros idiomas. Si el nombre de la entidad es inalterable, déjalo, pero el resto debe ser ${nombre} puro.`;
}
function reglaIdioma(idioma: Idioma): string {
  if (idioma === "ca") return "REGLA D'IDIOMA: Escriu en català perfecte, amb accents correctes i sense faltes.";
  if (idioma === "en") return "LANGUAGE RULE: Write in flawless English. No spelling or grammar mistakes.";
  return "REGLA DE IDIOMA: Escribe en español ibérico (España) perfecto, con tildes correctas y sin faltas.";
}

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

export async function POST(req: NextRequest) {
  try {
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
    const idioma = (["es", "ca", "en"].includes(String(body.idioma)) ? String(body.idioma) : "es") as Idioma;
    const tono = TONOS.includes(String(body.tono)) ? String(body.tono) : "Cercano";
    const descripcionImagen = String(body.descripcionImagen || "").trim();
    const primera = body.primera !== false; // por defecto cuenta como generación nueva

    if (!tema && !imagenBuf && !descripcionImagen) {
      return NextResponse.json({ error: "Escribe un título/motivo o sube una foto." }, { status: 400 });
    }

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "no_autenticado", mensaje: "Inicia sesión para generar contenido." }, { status: 401 });

    const { data: profile } = await supabase
      .from("profiles")
      .select("plan_actual, plan_estado, es_admin, posts_gratis_usados, tipo_entidad, sector, mision_valores, publico_objetivo, acepta_mencion_go2")
      .eq("id", user.id).single();

    const gating: PerfilGating = { plan_actual: profile?.plan_actual, plan_estado: profile?.plan_estado, es_admin: profile?.es_admin, posts_gratis_usados: profile?.posts_gratis_usados, tipo_entidad: profile?.tipo_entidad };
    const perfilGating = { ...gating, id: user.id };

    // Modo Demo (solo admin): Neutral / ONG / Empresa / Creator. Cambia el rol y,
    // en Neutral, quita el sesgo de causa social y la mención/contexto de la entidad.
    const demoPerfil = resolverDemoPerfil(body.demo_profile, profile?.es_admin);
    const neutro = demoPerfil === "neutral";

    if (!isPlanActivo(gating)) {
      return NextResponse.json({ error: "plan_suspendido", mensaje: "Tu suscripción tiene un pago pendiente. Actualiza tu método de pago para seguir generando contenido." }, { status: 402 });
    }
    const featRed = redSocial.toLowerCase();
    if (!canUseFeature(gating, featRed)) {
      return NextResponse.json({ error: "feature_no_disponible", mensaje: `${redSocial} no está disponible en tu plan. Mejora tu plan para usarlo.`, feature: featRed }, { status: 403 });
    }
    // Solo la primera generación del post consume límite; los cambios de tono/idioma
    // posteriores son variantes del mismo post y no descuentan.
    if (primera && !puedeGenerarPostGratis(gating)) {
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

    // En Neutral no se inyecta el contexto real de la entidad (demo limpio).
    const contextoUsuario = neutro ? "" : [
      profile?.sector && `Sector: ${profile.sector}`,
      profile?.mision_valores && `Misión: ${profile.mision_valores}`,
      profile?.publico_objetivo && `Público objetivo: ${profile.publico_objetivo}`,
    ].filter(Boolean).join("\n");
    const bloqueMencion = (!neutro && profile?.acepta_mencion_go2)
      ? `\nAl final del post, añade una mención discreta tipo "Contenido creado con o2Wave, de la asociación @go2.bcn", natural y sin alterar el mensaje principal.`
      : "";

    const reglasRed =
      redSocial === "Instagram" ? "Máximo 150 palabras, impacto visual."
      : redSocial === "Facebook" ? "Hasta 200 palabras, narrativo."
      : redSocial === "X" ? "MÁXIMO 280 caracteres en total (hashtags incluidos). Directo, con gancho. 1-2 hashtags o ninguno."
      : redSocial === "LinkedIn" ? "700-1500 caracteres, registro profesional, gancho inicial, 3-5 hashtags no genéricos."
      : redSocial === "WhatsApp" ? "Máximo 80 palabras, conversacional, SIN hashtags ni #."
      : "Máximo 150 palabras.";
    const esWhatsApp = redSocial === "WhatsApp";
    const anioActual = new Date().getFullYear(); // se calcula solo; no hay que actualizarlo cada año

    const rolLinea = demoPerfil ? rolDemoTexto(demoPerfil) : "Eres un experto en comunicación para el tercer sector y PYMEs.";
    const system = `${rolLinea} Generas copys auténticos, directos y listos para publicar en redes.
${INSTRUCCION_TILDES}
${instruccionIdioma(idioma)}
${reglaIdioma(idioma)}`;

    // Fuente del contexto visual: la foto (si viene) o su descripción guardada.
    // Clave: el post SIEMPRE habla del sujeto real de la imagen; el título es solo
    // el enfoque/intención del usuario y NO sustituye lo que muestra la foto.
    const bloqueVisual = imagenBuf
      ? `\nTienes una FOTO adjunta. PRIMERO identifica el sujeto principal de la imagen (qué es exactamente: objeto, planta, persona, producto, lugar, con sus detalles) y escribe el post SOBRE ESO, fiel a lo que se ve.${tema ? ` El usuario añade este ángulo o intención: "${tema}". Úsalo para ENFOCAR el mensaje, pero NO sustituyas el sujeto de la foto por el título: combínalos (el post habla de lo que muestra la imagen, con ese enfoque).` : " El usuario no ha dado título: infiérelo de la foto."}\n`
      : descripcionImagen
      ? `\nLa publicación acompaña a esta imagen: "${descripcionImagen}". El post debe hablar de lo que muestra la imagen.${tema ? ` Enfoque/intención del usuario: "${tema}" — úsalo para orientar el mensaje SIN sustituir el sujeto de la imagen.` : ""}\n`
      : "";

    const prompt = `${neutro
      ? `Escribe el texto de una publicación para ${redSocial}.`
      : `Escribe el texto de una publicación para ${redSocial} de "${nombreOrganizacion || "la organización"}" (${tipoOrganizacion}).`}
${tema ? `Tema / motivo: ${tema}\n` : ""}Tono: ${tono} (refléjalo en el vocabulario y la energía).
${contextoUsuario ? `\nCONTEXTO DE LA ENTIDAD:\n${contextoUsuario}\n` : ""}${bloqueVisual}
Formato de red: ${reglasRed}
${(esWhatsApp || !incluirHashtags) ? "❌ Sin hashtags" : "✅ Con hashtags relevantes"} | ${incluirEmojis ? "✅ Con emojis con moderación" : "❌ Sin emojis"}${(!esWhatsApp && incluirHashtags) ? `\nHASHTAGS: cada hashtag es una o varias palabras unidas sin espacios, TODAS bien escritas en ${NOMBRE_IDIOMA[idioma]} (sin erratas, sin letras de más ni de menos, sin acentos mal colocados, sin palabras inventadas ni pegadas de forma rara). Revísalos UNO A UNO antes de responder y descarta cualquiera que no esté perfecto. Si usas un año, que sea ${anioActual}; si el año no aporta, no lo pongas.` : ""}${bloqueMencion}`;

    // Con imagen en la primera pasada: pedimos JSON {texto, descripcion} para
    // guardar una lectura corta de la foto y reusarla en variantes posteriores.
    const pedirDescripcion = !!imagenBuf;
    const promptFinal = pedirDescripcion
      ? `${prompt}\n\nDevuelve EXACTAMENTE este JSON, sin texto antes ni después:\n{"texto":"el post completo listo para publicar","descripcion":"descripción objetiva y breve (1-2 frases) de lo que se ve en la foto, en español, para reutilizar"}`
      : `${prompt}\n\nDevuelve SOLO el texto del post, listo para publicar, sin explicaciones.`;

    const userContent = imagenBuf
      ? [
          { type: "image" as const, source: { type: "base64" as const, media_type: imagenMime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: imagenBuf.toString("base64") } },
          { type: "text" as const, text: promptFinal },
        ]
      : promptFinal;

    const res = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1200,
      system,
      messages: [{ role: "user", content: userContent }],
    });
    const raw = res.content[0]?.type === "text" ? res.content[0].text : "";

    let texto = "";
    let descripcion = descripcionImagen;
    if (pedirDescripcion) {
      const data = parseJSON(raw) as { texto?: string; descripcion?: string } | null;
      texto = (data?.texto || "").trim();
      if (data?.descripcion) descripcion = String(data.descripcion).trim();
      if (!texto) texto = raw.trim(); // fallback si el JSON no se pudo estructurar
    } else {
      texto = raw.trim();
    }
    if (!texto) {
      return NextResponse.json({ error: "No se pudo generar el texto. Inténtalo de nuevo." }, { status: 502 });
    }

    if (primera) await contarUsoGratis(supabase, perfilGating);
    return NextResponse.json({ texto, descripcion });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error desconocido";
    return NextResponse.json({ error: `Error generando texto: ${msg}` }, { status: 500 });
  }
}
