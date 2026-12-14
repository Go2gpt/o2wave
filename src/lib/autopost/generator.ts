import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generarImagenIA } from "@/lib/imageGen";
import { composeImage, bannerMarca, type BannerVariante } from "@/lib/composeImage";
import { proximaPublicacion } from "@/lib/autopost/schedule";
import { construirPieza, featuresCandidatas, validarCopy, type Pieza } from "@/lib/autopost/tipos";
import { reservarSiguiente, type EstadoCiclo } from "@/lib/autopost/rotacion";
import { enviarAutopostSinNovedad } from "@/lib/emails";

/**
 * Generación de piezas de autopost con perfil "producto" (marketing de o2Wave).
 * Fase 1a — uso interno. Cada pieza = texto + imagen IA, cross-post FB+IG.
 * Solo servidor.
 */

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = "claude-sonnet-4-6";
const MAX_IG_CHARS = 2200;

/* ============================================================================
 * Perfilado del copy autopost — guía Marketing v1 (guia-copy-autopost-o2wave-v1)
 * Decisiones aplicadas: 4 focos (A/B/C/D), política features A, hashtags SIN
 * tildes, arquetipos Ana/Carlos/María. Actualizar aquí si sale una v1.1.
 * ==========================================================================*/

/** Fórmula obligatoria al nombrar el "para quién" (nunca reducir a org/negocio ni a "creadores"). */
const AUDIENCIA = "ONGs, empresas y personas";

interface Arquetipo { nombre: string; rol: string; equipo: string; problema: string; subvariantes: string[]; publico: "ong" | "pyme" | "particular" }

const ARQUETIPOS: Arquetipo[] = [
  {
    nombre: "Ana", rol: "dirige una pequeña ONG", equipo: "3-5 personas voluntarias o mixta",
    problema: "las redes son una tarea más que nadie quiere asumir; tiempo escaso y nadie con perfil de comunicación",
    subvariantes: ["ONG de reforestación en zona rural", "asociación de apoyo a personas mayores en el barrio", "protectora de animales pequeña", "asociación cultural local (teatro amateur, patrimonio)"],
    publico: "ong",
  },
  {
    nombre: "Carlos", rol: "dirige o trabaja en una pyme o emprendimiento pequeño", equipo: "solo o con 1-2 personas",
    problema: "las redes son una tarea más entre veinte; el cliente delante siempre gana prioridad y publicar queda para el final del día",
    subvariantes: ["estudio de diseño gráfico de 2 personas", "cafetería con servicio delivery", "freelance desarrollador web", "taller mecánico de barrio o pequeño comercio local"],
    publico: "pyme",
  },
  {
    nombre: "María", rol: "lleva un proyecto personal", equipo: "solo ella misma",
    problema: "su marca personal ES su trabajo, pero mantenerla activa en redes le agota; perfeccionista, tarda horas en cada post",
    subvariantes: ["coach de bienestar y hábitos", "creadora de contenido cultural o educativo", "autora auto-publicada", "terapeuta con consulta propia (psicóloga, fisio, nutricionista)"],
    publico: "particular",
  },
];

interface Foco { id: string; usaArquetipo: boolean; cta: "general" | "curiosidad" | "beneficio"; hashFoco: string[]; molde: string }

// Foco #0 "novedad reciente" ELIMINADO (alucinaba features). 4 focos rotativos.
const FOCOS: Foco[] = [
  { id: "narrativo", usaArquetipo: true, cta: "beneficio", hashFoco: ["#CasosDeUso", "#InspiracionDigital"],
    molde: "Presenta al personaje, describe SU problema semanal específico con las redes, y muestra en concreto cómo o2Wave lo resuelve (describe la idea en una frase → genera texto e imagen listos)." },
  { id: "educativo", usaArquetipo: false, cta: "curiosidad", hashFoco: ["#ComunicacionEfectiva", "#TipsRedesSociales", "#ContenidoDeValor"],
    molde: `Da un consejo de comunicación genuinamente útil (UNA idea por post, cuidar el primer segundo, medir tras 3 semanas...). Plantea el problema real y menciona o2Wave al final como resolución. Cubre en el cierre a ${AUDIENCIA}.` },
  { id: "beneficio", usaArquetipo: false, cta: "general", hashFoco: ["#AhorraTiempo", "#Productividad"],
    molde: `Describe la fricción genérica del proceso manual (pensar tema, redactar, buscar imagen, ajustar tono), presenta la solución y cierra cubriendo a ${AUDIENCIA}.` },
  { id: "contraste", usaArquetipo: false, cta: "general", hashFoco: ["#TransformacionDigital", "#Productividad"],
    molde: "Contraste ANTES/DESPUÉS: una semana sin o2Wave (fricción concreta y humana: pestañas abiertas, listas tachadas, café frío, tarde) y una con o2Wave (fricción reducida). PROHIBIDO usar cifras numéricas de tiempo o engagement." },
];

// Hashtags canónicos (v1, SIN tildes). Lista CERRADA: el modelo no inventa hashtags.
const HASH_BASE = ["#o2Wave", "#IAparaRedes", "#ContenidoEnRedes", "#GestionDeRedes"];
const HASH_PUBLICO: Record<string, string[]> = {
  ong: ["#ONGs", "#TercerSector", "#ComunicacionSocial"],
  pyme: ["#Pymes", "#EmprendedoresDigitales", "#NegocioLocal"],
  particular: ["#ProyectosPersonales", "#FreelanceProductivo", "#MarcaPersonal"],
  generico: ["#ONGs", "#Pymes", "#ProyectosPersonales"],
};
// CTAs canónicas de piezaProducto (guía v2.1.2 §1.1): señal de navegador + ✨.
const CTAS: Record<Foco["cta"], string> = {
  general: "Prueba o2Wave desde el navegador — o2wave.app · sin instalación ✨",
  curiosidad: "Descubre cómo funciona · en tu navegador — o2wave.app ✨",
  beneficio: "Recupera esas horas · directamente en tu navegador — o2wave.app ✨",
};

/** Hashtags finales (9-10): base + público (por arquetipo o genérico) + foco. */
function hashtagsDe(foco: Foco, arq: Arquetipo): string[] {
  const publico = foco.usaArquetipo ? HASH_PUBLICO[arq.publico] : HASH_PUBLICO.generico;
  return [...HASH_BASE, ...publico, ...foco.hashFoco];
}

// Guardarraíles duros del copy (política features A + terminología prohibida).
const GUARDARRAILES = `REGLAS DURAS (no las incumplas nunca):
- NO menciones ni inventes features/módulos por nombre (p. ej. "Packs Temáticos", "Panel de Planificación", "Editor visual", "Calendario integrado", "Suite Pro/Premium/Enterprise"). Describe SOLO la capacidad genérica real: generar texto e imagen para redes a partir de una descripción, adaptado al perfil del usuario. Nada más.
- NO uses verbos de lanzamiento: "hoy lanzamos", "estrenamos", "hemos añadido", "acabamos de sacar", "ya disponible", "última novedad", "novedad reciente".
- NO inventes cifras ni estadísticas ("3x engagement", "5.000 ONGs", "en 5 minutos", "reduce un 80%"). Ninguna cifra concreta.
- NO inventes citas de usuarios ni testimonios reales.
- NO menciones competidores ni otras herramientas (Buffer, Later, Hootsuite, Canva, ChatGPT...).
- NO hagas promesas comerciales no verificadas ("gratis", "prueba 14 días", "sin tarjeta", precios) ni inventes planes.
- o2Wave es una WEB (webapp), NO una app de móvil. PROHIBIDO: "descarga la app", "descarga o2Wave", "en la app", "instala/instalar la app", "App Store", "Google Play", "Play Store". USA: "en o2wave.app", "desde tu navegador", "en la web", "sin instalación". Toda CTA lleva SIEMPRE "o2wave.app".
- Al hablar del "para quién", cubre SIEMPRE a "${AUDIENCIA}". Nunca reduzcas a "organización o negocio" ni a "creadores".
- Emojis: solo 🌊 o ✨, y SOLO en la CTA final (la CTA indicada ya lo trae). PROHIBIDOS ⏳ y 🚀 en cualquier posición. Nunca un emoji al principio ni suelto en el cuerpo.`;

// Reglas para la escena de imagen (image_prompt_en). Muestra el MOMENTO DE TRABAJO
// real (el problema/proceso manual), NO una escena aspiracional de éxito, pero SIN
// tono lúgubre (feedback Sebas: las imágenes tristes/oscuras desmotivan).
const IMAGEN_REGLAS = `El "image_prompt_en" es una descripción de ESCENA en INGLÉS (40-80 palabras) para un modelo fotorrealista. Muestra el MOMENTO DE TRABAJO real (la persona preparando su contenido), NO una escena de éxito aspiracional, pero SIN tono lúgubre. Elige y adapta UNA de estas escenas canónicas luminosas:
  1. A tidy desk in warm afternoon light: an open laptop, a cup of coffee and an open notebook; a person calmly thinking while looking at the laptop screen (focused, not exhausted).
  2. A bright coworking space with natural window light: one or two people working with normal, relaxed concentration.
  3. A calm work table next to a large window with warm afternoon light: an open laptop, a steaming cup of coffee, a small plant beside it.
  4. A home desk in natural daylight: a person writing in a physical notebook before moving to the laptop screen.
REGLAS DURAS de la imagen:
- ILUMINACIÓN Y ÁNIMO: "warm afternoon light, natural window light, neutral-to-positive mood, focused expression (not exhausted)". PROHIBIDO: "dark night", "single lamp only", "exhausted / tired / overwhelmed", "hands on head", "cold coffee as misery", "hunched despair", "late-hour clock (23:47)".
- 1-2 personas como máximo, expresión concentrada y tranquila (NUNCA agotamiento ni angustia).
- NO aspiracional: sin celebración, sin éxito triunfal, sin estética influencer / ring light, sin stock pulido.
- La escena SIEMPRE incluye un portátil (laptop) con la CARA EXTERIOR DE LA TAPA de frente a la cámara (se ve el respaldo de la tapa, no la pantalla). NUNCA un monitor de sobremesa, NUNCA el portátil de perfil. La tapa es una superficie oscura mate, prominente en el encuadre; la persona está detrás o al lado.
- NO describas TÚ el logo de la tapa: se añadirá automáticamente una especificación de logo detallada al final del prompt. Solo deja clara la tapa oscura mate de frente.
- PROHIBIDO cualquier UI/pantalla de app inventada, mockups, dashboards ni business charts.
- PROHIBIDO logos de marcas comerciales reales (Apple/manzana mordida, Windows/cuadrado de 4, Dell, HP, Lenovo, Google, Instagram, Facebook, TikTok, o cualquier otra marca existente).
- Termina siempre con "no real brand logos, no text, no letters, no watermarks".`;

// Variante MÓVIL de las reglas de imagen (Sebas 05/11): mucha gente crea/publica
// desde el teléfono, así que no siempre un ordenador. Escena real de móvil, SIN logo
// en el dispositivo (la marca la pone el titular/banner) y SIN pantalla/UI de app
// (o2Wave es web, no una app de móvil).
const IMAGEN_REGLAS_MOVIL = `El "image_prompt_en" es una descripción de ESCENA en INGLÉS (40-80 palabras) para un modelo fotorrealista. Muestra el MOMENTO DE TRABAJO real (la persona creando o publicando su contenido DESDE EL MÓVIL), NO una escena de éxito aspiracional, pero SIN tono lúgubre. Elige y adapta UNA de estas escenas canónicas luminosas:
  1. A cozy corner in warm afternoon light: a person sitting comfortably holding a smartphone in both hands as if calmly composing a social post, a cup of coffee and an open notebook nearby, a small plant.
  2. A calm bright room with natural window light: a person setting up a smartphone on a small tripod to film or photograph at home (small scale, not a studio), relaxed and focused.
  3. A tidy desk in warm daylight: a person holding a smartphone to publish, a closed laptop and a steaming coffee beside them.
  4. A person on a sofa in warm light, calmly publishing from their phone, focused and content.
REGLAS DURAS de la imagen:
- ILUMINACIÓN Y ÁNIMO: "warm afternoon light, natural window light, neutral-to-positive mood, focused expression (not exhausted)". PROHIBIDO: "dark night", "single lamp only", "exhausted / tired / overwhelmed", "hunched despair", estética influencer / ring light, stock pulido.
- 1-2 personas como máximo, expresión concentrada y tranquila (NUNCA agotamiento ni angustia).
- El móvil se ve DE LADO o POR DETRÁS: NUNCA una pantalla con contenido o interfaz legible. PROHIBIDO cualquier UI/pantalla de app inventada (o2Wave es web, no una app de móvil).
- NO un monitor de sobremesa como foco; NO mockups, dashboards ni business charts.
- PROHIBIDO logos de marcas comerciales reales (Apple, Samsung, Google, Instagram, Facebook, TikTok, o cualquier otra).
- Termina siempre con "no real brand logos, no text, no letters, no watermarks".`;

/* ============================================================================
 * Logo onda de la tapa del portátil — v1.4: lo DIBUJA Gemini con una spec
 * ultra-detallada (el composite mecánico del SVG se descartó: Gemini colocaba
 * el portátil en posiciones aleatorias y el logo quedaba flotando). El SVG
 * canónico queda archivado en src/lib/autopost/assets/ por si se retoma la vía
 * de detección de tapa por visión IA. LOGO_SPEC se anexa VERBATIM al final del
 * image_prompt_en que va a Gemini (mismos descriptores en todas las piezas).
 * ==========================================================================*/
const LOGO_SPEC = `LAPTOP LID LOGO — MANDATORY SPECIFICATION:
The laptop lid facing the camera must display a single glowing wave-shaped symbol.
SHAPE: single continuous horizontal wave, like a stylized flowing ribbon or brushstroke. Two soft crests (one left, one right) connected by a smooth curved line. Organic, hand-drawn feel like a signature or calligraphy stroke. SOLID FILLED shape (NOT thin outline strokes). Uniform thickness. Proportion ~3:1 (three times wider than tall). Smooth rounded ends, no sharp corners.
SIZE: occupies 35-45% of visible laptop lid width. Clearly visible from normal viewing distance. Centered horizontally on the lid, vertically centered or slightly above center.
COLOR/LIGHT: bright white #FFFFFF, luminous, backlit from inside the lid. Subtle warm glow around the shape (soft orange-white halo, radius ~5% of symbol width). Emits light like an Apple logo or Dell LED, but with the described shape. Strong contrast against dark matte laptop lid.
STYLE: minimalist, modern, elegant. Evokes fluid movement — water, air, sound wave.
PROHIBITED: real brand logos (Apple/Windows/HP/Dell/Lenovo/Asus/Acer/Samsung/Microsoft/etc), fruit shapes, geometric icons, tech-brand references, thin outline lines, extra symbols/stickers/decals on lid, any text/letters/numbers on or near symbol.`;

/** Deriva una escena visual EN (40-80 palabras) a partir del copy de una pieza. */
async function escenaDesdeTexto(texto: string): Promise<string> {
  // Alterna portátil (con logo de marca en la tapa) y móvil (sin logo): mucha gente
  // crea/publica desde el teléfono, así que no siempre un ordenador.
  const usarMovil = Math.random() < 0.45;
  const fallbackLaptop = `A tidy desk in warm afternoon light: an open laptop with its outer lid facing the camera (a dark matte lid, prominent in frame — we see the back of the lid, not the screen), a cup of coffee and an open notebook, a person calmly thinking while looking at the laptop, focused but not exhausted, natural window light. Documentary photorealistic. no real brand logos, no text, no letters, no watermarks.`;
  const fallbackMovil = `A cozy corner in warm afternoon light: a person holding a smartphone in both hands as if calmly composing a social post (the phone seen from the side or the back — no screen content visible), a cup of coffee and an open notebook nearby, a small plant, focused and calm. Documentary photorealistic. no real brand logos, no text, no letters, no watermarks.`;
  let escena = usarMovil ? fallbackMovil : fallbackLaptop;
  try {
    const promptLaptop = `The scene MUST include: a SINGLE person calmly working or thinking (focused, NOT tired or overwhelmed); a laptop with its OUTER LID facing the camera (we see the back of the lid, not the screen — dark matte lid, prominent in frame); warm afternoon / natural window light, neutral-to-positive mood. Do NOT describe any logo on the lid (a detailed logo spec is appended automatically). No desktop monitor, no laptop in profile. Avoid dark night, single lamp, exhaustion or despair.`;
    const promptMovil = `The scene MUST include: a SINGLE person calmly creating or publishing content FROM A SMARTPHONE (the phone seen from the side or the back — NO screen content or app interface visible); warm afternoon / natural window light, neutral-to-positive mood, focused expression (not exhausted). No desktop monitor as focus. Avoid any fake app UI, dark night, single lamp, exhaustion or despair.`;
    const prompt = `You are an art director. From this social post caption, write ONE vivid English VISUAL SCENE (40-80 words) for a photorealistic image model — concrete subjects, setting, objects, lighting, mood. NOT a slogan.
${usarMovil ? promptMovil : promptLaptop}
End with "no real brand logos, no text, no letters, no watermarks".

Caption:
${texto.slice(0, 600)}

Return ONLY the scene description, one paragraph.`;
    const res = await anthropic.messages.create({ model: MODEL, max_tokens: 300, messages: [{ role: "user", content: prompt }] });
    const raw = res.content[0]?.type === "text" ? res.content[0].text.trim() : "";
    if (raw.split(/\s+/).length >= 15) escena = raw;
  } catch { /* usa fallback */ }
  // Logo de la onda SOLO en la escena de portátil (en el móvil no va logo).
  return usarMovil ? escena : `${escena}\n\n${LOGO_SPEC}`;
}

/**
 * Gancho de portada (≤6 palabras) para ESTAMPAR sobre la imagen del autopost.
 * Antes las fotos salían sin una sola palabra → 0 "stopping power" en la parrilla.
 * Ignora CTA / URL / hashtags / línea de fuente del caption. Fallback: primeras
 * palabras del cuerpo. Devuelve "" si no hay nada usable (compose deja la foto tal cual).
 */
export async function generarTitular(caption: string): Promise<string> {
  const cuerpo = (caption || "")
    .split("\n")
    .filter((l) => !/o2wave\.app|https?:\/\/|^\s*#|^\s*\(fuente|^\s*─/i.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const recortar = (s: string) =>
    s.replace(/[*_`~]/g, "").replace(/^["'«»¡¿]+|["'«».!?…]+$/g, "").trim().split(/\s+/).slice(0, 7).join(" ").trim();
  try {
    const prompt = `Eres director creativo de portadas para Instagram. De este post, escribe UN gancho de portada en español que haga parar el scroll.
REGLAS: MÁXIMO 6 palabras. Potente y concreto (una pregunta directa o una afirmación con fuerza). SIN hashtags, SIN emojis, SIN comillas, SIN punto final, SIN la marca "o2Wave" ni URLs. Mayúscula inicial. Que se entienda solo, sin leer el resto del post.

POST:
${cuerpo.slice(0, 700)}

Devuelve SOLO el gancho, nada más.`;
    const res = await anthropic.messages.create({ model: MODEL, max_tokens: 40, messages: [{ role: "user", content: prompt }] });
    const raw = res.content[0]?.type === "text" ? res.content[0].text : "";
    const hook = recortar(raw);
    if (hook.split(/\s+/).length >= 2) return hook;
  } catch { /* usa fallback */ }
  return recortar(cuerpo);
}

/**
 * Estampa el gancho de portada sobre la imagen 4:5 del autopost (motor composeImage,
 * el mismo que el pack/crear-contenido). Tolerante: si algo falla, devuelve la
 * imagen original sin titular (nunca rompe la generación de la pieza).
 */
async function estamparTitular(imageBuffer: Buffer, caption: string): Promise<Buffer> {
  try {
    const titular = await generarTitular(caption);
    if (!titular) return imageBuffer;
    return await composeImage({
      imageBuffer, headline: titular,
      positionX: 50, positionY: 80, fontSize: 92,
      aspectRatio: "4:5", textAlign: "center", watermark: true,
    });
  } catch {
    return imageBuffer;
  }
}

/* ============================================================================
 * Banner tipográfico para piezas de MENSAJE (dato / educativa). El mensaje rinde
 * más en letra grande que en una foto → sin llamada a Gemini (más barato/rápido,
 * legibilidad perfecta). Usa bannerMarca (mismo módulo que composeImage).
 * ==========================================================================*/
const TIPOS_BANNER = new Set(["piezaDato", "piezaEducativa"]);
const PILL_POR_TIPO: Record<string, string> = { piezaDato: "Dato", piezaEducativa: "Consejo" };

// Paleta de color de banners (Dato/Consejo). El color ROTA por el subíndice del
// tipo, así dos banners seguidos —aunque sean del mismo tipo— nunca salen del
// mismo color (antes estaba cableado en la rotación y TODOS los "Dato" salían
// azules). Orden pensado para dar variedad en la parrilla; ajustable por Sebas.
const PALETA_BANNER: BannerVariante[] = ["azul", "verde", "naranja", "lila", "rosa"];
function colorBanner(entry: EstadoCiclo): BannerVariante {
  return PALETA_BANNER[(entry.subIndex ?? 0) % PALETA_BANNER.length];
}

/** Limpia el caption a solo cuerpo (sin CTA/URL/hashtags/fuente/firma). */
function cuerpoCaption(caption: string): string {
  return (caption || "")
    .split("\n")
    .filter((l) => !/o2wave\.app|https?:\/\/|^\s*#|^\s*\(fuente|^\s*─/i.test(l))
    .join(" ").replace(/\s+/g, " ").trim();
}

/** Título grande + subtítulo para el banner, a partir del copy. Fallback tolerante. */
async function bannerCampos(caption: string, tipo: string): Promise<{ titulo: string; subtitulo: string }> {
  const cuerpo = cuerpoCaption(caption);
  const esDato = tipo === "piezaDato";
  const instruccion = esDato
    ? `TÍTULO: la cifra o el dato principal con gancho, usando la CIFRA EXACTA que aparece en el post (NO la redondees ni la cambies), en pocas palabras (ej. "El 73% de las ONGs no mide sus redes"). SUBTÍTULO: una frase corta de contexto (por qué importa), máx ~12 palabras.`
    : `TÍTULO: la idea principal del post como gancho corto y potente (máx ~9 palabras). SUBTÍTULO: una frase de apoyo muy corta (máx ~12 palabras).`;
  try {
    const prompt = `Eres director de arte de carteles para Instagram. Convierte este post en un cartel tipográfico.
${instruccion}
REGLAS: español, sin emojis, sin hashtags, sin comillas, sin la marca "o2Wave" ni URLs. El TÍTULO manda: potente y legible de un vistazo.

POST:
${cuerpo.slice(0, 700)}

Responde SOLO con JSON válido: {"titulo": "...", "subtitulo": "..."}`;
    const res = await anthropic.messages.create({ model: MODEL, max_tokens: 200, messages: [{ role: "user", content: prompt }] });
    const raw = res.content[0]?.type === "text" ? res.content[0].text : "";
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      const o = JSON.parse(m[0]) as Record<string, unknown>;
      const titulo = typeof o.titulo === "string" ? o.titulo.trim() : "";
      const subtitulo = typeof o.subtitulo === "string" ? o.subtitulo.trim() : "";
      if (titulo) return { titulo, subtitulo };
    }
  } catch { /* usa fallback */ }
  const frase = cuerpo.split(/(?<=[.!?])\s/)[0] || cuerpo;
  return { titulo: frase.split(/\s+/).slice(0, 10).join(" "), subtitulo: "" };
}

/** Genera el banner tipográfico (4:5) de una pieza. `opts.variante` fuerza claro/
 * oscuro (si no, alterna); `opts.pill` sobreescribe la etiqueta. null si falla. */
async function generarBanner(caption: string, tipo: string, opts?: { variante?: "dark" | "light" | "naranja" | "lila" | "verde" | "azul" | "rosa" | "rojo"; pill?: string }): Promise<Buffer | null> {
  try {
    const { titulo, subtitulo } = await bannerCampos(caption, tipo);
    if (!titulo) return null;
    const variante = opts?.variante ?? (Math.random() < 0.5 ? "dark" : "light"); // alterna si no se fuerza
    const pill = opts?.pill ?? PILL_POR_TIPO[tipo] ?? "";
    return await bannerMarca({
      aspectRatio: "4:5", variante, pill,
      titulo, subtitulo: subtitulo || null,
      organizacion: "o2wave.app",
    });
  } catch { return null; }
}

/**
 * Regenera la imagen de una pieza (botón "Regenerar imagen"). Deriva una escena
 * nueva del copy, la genera con el mismo pipeline que C4 (generarImagenIA) y la
 * sube a post-images/autopost. Devuelve la URL pública o un error legible.
 */
export async function regenerarImagenAutopost(
  admin: SupabaseClient, cuentaId: string, texto: string, tipo?: string,
  opts?: { formato?: "foto" | "banner"; variante?: "dark" | "light" | "naranja" | "lila" | "verde" | "azul" | "rosa" | "rojo" },
): Promise<{ url: string } | { error: string }> {
  try {
    const formato = opts?.formato;
    // Banner si se pide explícitamente, o (sin elección) si el tipo es de mensaje.
    const quiereBanner = formato === "banner" || (!formato && !!tipo && TIPOS_BANNER.has(tipo));
    let buffer: Buffer | null = null;
    if (quiereBanner) buffer = await generarBanner(texto, tipo ?? "", { variante: opts?.variante });
    // Foto: si se pidió foto, o (sin forzar banner) como fallback del banner automático.
    if (!buffer && formato !== "banner") {
      const escena = await escenaDesdeTexto(texto);
      const gen = await generarImagenIA(escena, "4:5"); // 1080×1350: óptimo IG feed + FB cross-post (Sebas 04-ago)
      if (!gen) return { error: "No se pudo generar la imagen (Gemini/Replicate)." };
      buffer = await estamparTitular(gen.buffer, texto); // gancho de portada sobre la foto
    }
    if (!buffer) return { error: "No se pudo generar el banner." };
    const path = `autopost/${cuentaId}/${Date.now()}-regen.png`;
    const { error } = await admin.storage.from("post-images").upload(path, buffer, { contentType: "image/png", upsert: false });
    if (error) return { error: `No se pudo subir la imagen: ${error.message}` };
    return { url: admin.storage.from("post-images").getPublicUrl(path).data.publicUrl };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "error al regenerar" };
  }
}

export interface CuentaGen {
  id: string; etiqueta: string; perfil_publicacion: string;
  auto_approve: boolean; frecuencia_semanal: number;
  dias_horas: { dia: number; hora: string }[] | null;
}
export interface ResultadoGen { cuenta: string; generadas: number; programadas: number; pendientes: number; saltada: boolean }

async function piezaProducto(foco: Foco, arquetipo: Arquetipo): Promise<{ texto: string; hashtags: string[]; img: string } | null> {
  const sub = arquetipo.subvariantes[Math.floor(Math.random() * arquetipo.subvariantes.length)];
  const cta = CTAS[foco.cta];
  // ~45% móvil (sin logo) / ~55% portátil (con logo de la onda en la tapa).
  const usarMovil = Math.random() < 0.45;
  const contexto = foco.usaArquetipo
    ? `PROTAGONISTA (ficticio; NO uses nombres reales de personas, ONGs, empresas ni ciudades): ${arquetipo.nombre}, que ${arquetipo.rol}. Variante concreta: ${sub}. Equipo: ${arquetipo.equipo}. Problema típico: ${arquetipo.problema}.`
    : `SIN protagonista concreto (post genérico).`;

  const prompt = `Eres el community manager de o2Wave, una app que genera contenido para redes (texto + imágenes con IA) para ${AUDIENCIA}. Escribe UN post de marketing para las redes de o2Wave (Instagram + Facebook), tono profesional y cercano.

TIPO DE POST — foco "${foco.id}": ${foco.molde}
${contexto}

${GUARDARRAILES}

${usarMovil ? IMAGEN_REGLAS_MOVIL : IMAGEN_REGLAS}

Termina el "texto" con EXACTAMENTE esta llamada a la acción, tal cual y en su propia línea al final: "${cta}"

Responde SOLO con JSON válido:
{
  "texto": "caption lista para publicar (máx 1500 caracteres), SIN hashtags en el cuerpo, terminando con el CTA indicado",
  "image_prompt_en": "escena en INGLÉS que cumple TODAS las reglas de imagen de arriba"
}`;
  // Hasta 3 intentos: valida el copy final (§4C: señal de navegador + sin ⏳/🚀 + sin "gratis").
  for (let i = 0; i < 3; i++) {
    try {
      const res = await anthropic.messages.create({ model: MODEL, max_tokens: 900, messages: [{ role: "user", content: prompt }] });
      const raw = res.content[0]?.type === "text" ? res.content[0].text : "";
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) continue;
      const o = JSON.parse(m[0]) as Record<string, unknown>;
      const texto = typeof o.texto === "string" ? o.texto.trim() : "";
      const img = typeof o.image_prompt_en === "string" && o.image_prompt_en.trim().length > 10 ? o.image_prompt_en.trim() : "";
      if (!texto || !img) continue;
      const err = validarCopy(texto, "piezaProducto");
      if (err) { console.warn(`autopost piezaProducto: copy inválido (${err}) — reintento ${i + 1}/3`); continue; }
      // La spec del logo se anexa VERBATIM (misma onda en todas las piezas).
      // Hashtags SIEMPRE de la lista canónica (el modelo no los inventa).
      return { texto, hashtags: hashtagsDe(foco, arquetipo), img: usarMovil ? img : `${img}\n\n${LOGO_SPEC}` };
    } catch { /* reintento */ }
  }
  return null;
}

/**
 * Genera hasta `frecuencia_semanal` piezas para la cuenta esta semana.
 * Idempotente: cuenta las ya creadas esta semana y solo completa las que falten.
 * auto_approve (solo producto) → scheduled con publish_at; si no → pending_review.
 */
export async function generarPiezasAutopost(admin: SupabaseClient, cuenta: CuentaGen, semanaInicio: string, semanaIdx: number): Promise<ResultadoGen> {
  const { count } = await admin.from("autopost_posts")
    .select("*", { count: "exact", head: true })
    .eq("cuenta_id", cuenta.id).gte("created_at", `${semanaInicio}T00:00:00Z`);
  const ya = count ?? 0;
  const objetivo = Math.max(1, Math.min(3, cuenta.frecuencia_semanal || 1));
  const faltan = objetivo - ya;
  if (faltan <= 0) return { cuenta: cuenta.etiqueta, generadas: 0, programadas: 0, pendientes: 0, saltada: true };

  const autoAprob = cuenta.auto_approve && cuenta.perfil_publicacion === "producto";
  let generadas = 0, programadas = 0, pendientes = 0;

  for (let k = 0; k < faltan; k++) {
    // Rotación canónica v2.1: RESERVA el slot (avanza el ciclo) ANTES de generar,
    // para que disparos solapados no dupliquen tipo/subvariante (bug v2.1.2).
    const ciclo = await reservarSiguiente(admin, cuenta.id);
    const estado = autoAprob ? "scheduled" : "pending_review";
    const publishAt = autoAprob ? proximaPublicacion(cuenta.dias_horas) : null;
    // La primera pieza de la semana lleva semana_inicio (índice único anti-duplicado).
    const semanaCol = ya === 0 && k === 0 ? semanaInicio : null;

    const r = await crearPieza(admin, cuenta.id, cuenta.perfil_publicacion, ciclo, { estado, publishAt, semanaInicio: semanaCol, sufijo: `${k}` });
    if (!r) continue; // pieza fallida: su slot ya quedó consumido (se recupera en la siguiente ejecución)
    generadas++; if (autoAprob) programadas++; else pendientes++;
  }
  return { cuenta: cuenta.etiqueta, generadas, programadas, pendientes, saltada: false };
}

/**
 * Crea e inserta UNA pieza del tipo indicado (v2.1). piezaProducto usa el motor
 * v1.4 (foco+arquetipo+onda); el resto de tipos vienen de tipos.ts. Guarda el
 * `tipo` en autopost_posts. Tolerante: si falla el texto/insert devuelve null.
 */
async function crearPieza(
  admin: SupabaseClient, cuentaId: string, perfil: string, entry: EstadoCiclo,
  opts: { estado: string; publishAt: string | null; semanaInicio: string | null; sufijo?: string; novedad?: { featureId?: string } },
): Promise<{ id: string; texto: string; imagen_url: string | null; tipo: string } | null> {
  let pieza: Pieza | null;
  if (entry.tipo === "piezaProducto") {
    const foco = FOCOS[Math.floor(Math.random() * FOCOS.length)];
    const arquetipo = ARQUETIPOS[Math.floor(Math.random() * ARQUETIPOS.length)];
    pieza = await piezaProducto(foco, arquetipo);
  } else {
    // subIndex → subvariante/causa rota de forma determinista por tipo.
    pieza = await construirPieza(entry.tipo, { variante: entry.variante, subIndex: entry.subIndex, novedad: opts.novedad });
  }
  if (!pieza) return null;

  // Imagen 4:5 (1080×1350, óptimo IG feed + FB cross-post). Tolerante: si falla, la pieza va sin imagen.
  // Dato/educativa → banner tipográfico (sin foto IA). Resto → foto IA + titular estampado.
  let imagenUrl: string | null = null;
  try {
    let buffer: Buffer | null = null;
    if (TIPOS_BANNER.has(entry.tipo)) {
      buffer = await generarBanner(pieza.texto, entry.tipo, { variante: colorBanner(entry) });
    }
    if (!buffer) { // resto de tipos, o fallback si el banner falla
      const gen = await generarImagenIA(pieza.img, "4:5"); // 1080×1350: óptimo IG feed + FB cross-post (Sebas 04-ago)
      if (gen) buffer = await estamparTitular(gen.buffer, pieza.texto); // gancho de portada sobre la foto
    }
    if (buffer) {
      const path = `autopost/${cuentaId}/${Date.now()}-${opts.sufijo ?? "0"}.png`;
      const { error: upErr } = await admin.storage.from("post-images").upload(path, buffer, { contentType: "image/png", upsert: false });
      if (!upErr) imagenUrl = admin.storage.from("post-images").getPublicUrl(path).data.publicUrl;
    }
  } catch { /* pieza sin imagen */ }

  const texto = `${pieza.texto}\n\n${pieza.hashtags.join(" ")}`.trim().slice(0, MAX_IG_CHARS);
  const { data, error } = await admin.from("autopost_posts").insert({
    cuenta_id: cuentaId, estado: opts.estado, perfil_publicacion: perfil, tipo: entry.tipo,
    texto, imagen_url: imagenUrl, red: "ambas", publish_at: opts.publishAt,
    semana_inicio: opts.semanaInicio,
  }).select("id").single();
  if (error) { console.error("autopost crear pieza insert:", error.message); return null; }
  return { id: data.id as string, texto, imagen_url: imagenUrl, tipo: entry.tipo };
}

/**
 * Generación MANUAL ("Generar pack ahora"): bypassa el guard semanal, siempre a
 * pending_review. RESERVA el slot ANTES de generar (1 pieza/disparo) para que
 * clics rápidos no dupliquen tipo/subvariante (bug v2.1.2). Solo producto.
 */
export async function generarPiezaManual(admin: SupabaseClient, cuentaId: string, perfil: string): Promise<{ pieza_id: string; texto: string; imagen_url: string | null; tipo: string } | { error: string }> {
  const ciclo = await reservarSiguiente(admin, cuentaId); // reserva antes de generar
  const r = await crearPieza(admin, cuentaId, perfil, ciclo, { estado: "pending_review", publishAt: null, semanaInicio: null, sufijo: "manual" });
  if (!r) return { error: "No se pudo generar la pieza (texto o imagen)." };
  return { pieza_id: r.id, texto: r.texto, imagen_url: r.imagen_url, tipo: r.tipo };
}

/**
 * piezaNovedad AD-HOC: NO entra en la rotación (no avanza el ciclo). La feature se
 * elige de la whitelist filtrada por las 3 condiciones de Marketing (activa +
 * no anunciada + no caducada). Si el panel pasa un featureId se respeta solo si
 * sigue siendo candidato. Si NO hay candidatas → aborta y avisa a Sebas por email
 * (auto-poda garantizada). Siempre pending_review, solo producto.
 */
export async function generarPiezaNovedadManual(
  admin: SupabaseClient, cuentaId: string, perfil: string, ctx?: { featureId?: string },
): Promise<{ pieza_id: string; texto: string; imagen_url: string | null } | { error: string }> {
  const cands = featuresCandidatas(new Date());
  if (cands.length === 0) {
    await enviarAutopostSinNovedad({ motivo: "Whitelist vacía o todas las features caducadas / ya anunciadas." });
    return { error: "No hay features candidatas a novedad. Whitelist vacía o toda caducada. Se ha avisado a Sebas por email." };
  }
  const featureId = (ctx?.featureId && cands.find((f) => f.id === ctx.featureId)?.id) || cands[0].id;
  // Fuera de la rotación: entry sintético, no avanza el ciclo.
  const entry: EstadoCiclo = { tipo: "piezaNovedad", semana: 0, subIndex: 0, subIndices: {} };
  const r = await crearPieza(admin, cuentaId, perfil, entry, { estado: "pending_review", publishAt: null, semanaInicio: null, sufijo: "novedad", novedad: { featureId } });
  if (!r) return { error: "No se pudo generar la pieza de novedad." };
  return { pieza_id: r.id, texto: r.texto, imagen_url: r.imagen_url };
}
