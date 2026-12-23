import Anthropic from "@anthropic-ai/sdk";
import type { BannerVariante } from "@/lib/composeImage";

/**
 * Cerebro del "modo anuncio" de o2Wave: genera recomendaciones para publicaciones
 * PAGADAS (ads en Meta/Instagram), con las buenas prácticas de publicidad metidas
 * dentro — basadas en lo que de verdad convierte (ver PLAYBOOK).
 *
 * Principio del producto: la app RECOMIENDA como experta, el cliente DECIDE, y
 * siempre queda claro quién tocó qué. NUNCA se garantiza el éxito al 100%.
 *
 * Fase 1 (sin App Review de Meta): genera copy + creatividad + público + presupuesto
 * sugeridos; el cliente lanza a mano en "Promocionar". Fase 2 (con App Review):
 * la misma recomendación se lanza con 1 clic por la Marketing API.
 */

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = "claude-sonnet-4-6";

const DESTINO = "o2wave.app";
const MARCA = "o2Wave";

/** Técnicas de publicidad que funcionan, destiladas de fuentes reales (Meta 2026,
 *  análisis de >500k$ en anuncios, fórmulas de copy AIDA/PAS). Se inyecta en el prompt
 *  para que el generador las aplique SIEMPRE. */
export const PLAYBOOK = [
  "El creativo es ~80% del resultado; la segmentación fina importa menos. Prioriza el gancho.",
  "Copy en PAS para público frío: Problema → Agitar → Solución. El gancho, en las 5 primeras palabras.",
  "Texto principal (primary text) <= 125 caracteres para que se vea entero en móvil.",
  "Titular de Meta <= 40 caracteres, directo. El titular de la IMAGEN puede ser algo más largo.",
  "Un solo foco visual, poco texto en la imagen, CTA claro, y prueba social (p.ej. 'Probado en Generación o2').",
  "Gana la VARIEDAD: siempre 3 variantes de ángulo para que los datos elijan. Cambiar una sola variable entre variantes.",
  "Formato 4:5 (feed) y 9:16 (stories/reels). El vídeo/Reel corto (5-10s) abre público nuevo y suele salir más barato.",
  "Refrescar el creativo antes de que se queme (fatiga) para que no suba el coste.",
].join(" ");

export type AnguloAnuncio = "generico" | "ong" | "autonomo" | "creador";
export type ObjetivoAnuncio = "trafico" | "registros" | "alcance";

export interface VarianteAnuncio {
  /** Titular grande para la imagen (puede pasar de 40 car). */
  titular: string;
  /** Titular para el campo de Meta, <= 40 car. */
  titular_meta: string;
  /** Apoyo breve bajo el titular en la imagen. */
  subtitulo: string;
  /** Texto del anuncio (primary text), PAS, <= 125 car. */
  copy_primario: string;
  /** Texto del botón. */
  cta: string;
  /** Qué técnica usa esta variante (transparencia): "PAS", "prueba social", "aspiracional"... */
  angulo_hook: string;
}

export interface PublicoSugerido {
  descripcion: string;
  intereses: string[];
  edad: string;
  ubicacion: string;
}

export interface PresupuestoSugerido {
  importe_min: number;
  importe_recomendado: number;
  dias: number;
  moneda: string;
}

export interface RecomendacionAnuncio {
  angulo: AnguloAnuncio;
  objetivo: ObjetivoAnuncio;
  destino: string;
  color: BannerVariante;
  variantes: VarianteAnuncio[];
  publico: PublicoSugerido;
  presupuesto: PresupuestoSugerido;
  /** Recordatorio honesto para el cliente. */
  nota: string;
}

interface AnguloDef {
  etiqueta: string;
  /** A quién le habla y con qué promesa — guía para la IA. */
  brief: string;
  /** Ejemplo de titular (semilla, la IA puede mejorarlo). */
  titular_semilla: string;
  publico: PublicoSugerido;
}

export const ANGULOS: Record<AnguloAnuncio, AnguloDef> = {
  generico: {
    etiqueta: "Genérico (paraguas)",
    brief: "Habla a CUALQUIERA que lleve sus propias redes (ONG, autónomo, empresa o particular). Promesa universal, sin encasillar.",
    titular_semilla: "Publica como un profesional. Sin serlo.",
    publico: {
      descripcion: "Personas que gestionan sus propias redes sociales",
      intereses: ["marketing en redes sociales", "Canva", "Instagram para empresas", "community manager"],
      edad: "25-55",
      ubicacion: "España",
    },
  },
  ong: {
    etiqueta: "ONG / tercer sector",
    brief: "Habla a quien lleva las redes de una ONG sin tiempo ni presupuesto para un community manager. Dolor: comunicar bien sin recursos.",
    titular_semilla: "El community manager que tu ONG no puede pagar.",
    publico: {
      descripcion: "Personas en ONGs y entidades del tercer sector",
      intereses: ["ONG", "voluntariado", "tercer sector", "captación de fondos", "marketing social"],
      edad: "25-60",
      ubicacion: "España",
    },
  },
  autonomo: {
    etiqueta: "Autónomo / empresa",
    brief: "Habla al autónomo o pequeña empresa que lleva él mismo las redes del negocio y pierde horas. Dolor: tiempo y constancia.",
    titular_semilla: "¿Llevas tú las redes de tu negocio? Que las haga la IA.",
    publico: {
      descripcion: "Autónomos y pequeñas empresas",
      intereses: ["autónomos", "emprendimiento", "pequeña empresa", "marketing digital", "Canva"],
      edad: "25-55",
      ubicacion: "España",
    },
  },
  creador: {
    etiqueta: "Particular / aspirante a creador",
    brief: "Habla al particular que quiere CRECER en redes (marca personal, llegar a ser creador/influencer) y no sabe por dónde empezar. Tono aspiracional.",
    titular_semilla: "¿Quieres crecer en redes? Publica como un pro.",
    publico: {
      descripcion: "Particulares que quieren crecer en redes / marca personal",
      intereses: ["creador de contenido", "marca personal", "crecer en Instagram", "influencer", "edición de vídeo"],
      edad: "18-40",
      ubicacion: "España",
    },
  },
};

const PRESUPUESTO_TEST: PresupuestoSugerido = { importe_min: 5, importe_recomendado: 25, dias: 5, moneda: "EUR" };

const NOTA_HONESTA =
  "Recomendación basada en datos y buenas prácticas, no garantiza el éxito al 100%. " +
  "Lanza las 3 variantes, mide coste por clic/registro y quédate con la ganadora. Refresca el creativo cada 1-2 semanas.";

export interface OpcionesAnuncio {
  angulo: AnguloAnuncio;
  objetivo?: ObjetivoAnuncio;
  color?: BannerVariante;
  /** Contexto extra del cliente (su nombre, su causa, su oferta) para personalizar. */
  contexto?: string;
}

function extraerJSON(texto: string): unknown {
  const limpio = texto.replace(/```json\s*|\s*```/g, "").trim();
  const ini = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (ini < 0 || fin < 0) throw new Error("La IA no devolvió JSON de anuncio.");
  return JSON.parse(limpio.slice(ini, fin + 1));
}

function recortar(s: unknown, max: number): string {
  const t = String(s ?? "").trim();
  return t.length > max ? t.slice(0, max).trim() : t;
}

/** Construye el prompt del generador de copy. `conFoto` adapta las instrucciones
 *  cuando el usuario ha subido su propia imagen (la IA la observa y escribe acorde). */
function construirPromptAnuncio(def: AnguloDef, objetivo: ObjetivoAnuncio, contexto: string | undefined, conFoto: boolean): string {
  return `Eres experto en publicidad de resultados en Meta/Instagram. Creas el copy de un ANUNCIO PAGADO para la app ${MARCA} (una IA que crea el contenido de redes sociales de la gente). El clic lleva a ${DESTINO}.

PÚBLICO Y PROMESA DE ESTE ANUNCIO: ${def.brief}
Titular de referencia (puedes mejorarlo): "${def.titular_semilla}"
OBJETIVO: ${objetivo === "registros" ? "que la persona se registre en la app" : objetivo === "alcance" ? "máximo alcance" : "clics a la web"}.
${contexto ? `${conFoto ? "COMENTARIO DEL CLIENTE SOBRE LA CAMPAÑA" : "CONTEXTO DEL CLIENTE"}: ${contexto}` : ""}
${conFoto ? `\nEl cliente ha SUBIDO SU PROPIA FOTO (adjunta) para usarla como imagen del anuncio. OBSERVA la imagen con atención y escribe los textos ACORDES a lo que se ve en ella (personas, producto, lugar, ambiente, objeto principal), combinándolo con el comentario de arriba. El titular y los textos deben encajar con la foto, no contradecirla. No describas la foto literalmente: véndela. No inventes datos que no se vean ni se digan.\n` : ""}
APLICA ESTAS BUENAS PRÁCTICAS SIEMPRE: ${PLAYBOOK}

Reglas de lenguaje: español estándar neutro; NO uses "-e" inclusivo; la arroba (tod@s) sí se permite. No inventes datos, cifras ni promesas que la app no cumpla.

Devuelve SOLO un JSON con esta forma exacta (3 variantes, cambiando el ÁNGULO/gancho entre ellas, no todo):
{
  "variantes": [
    {
      "titular": "titular potente para la imagen",
      "titular_meta": "titular <=40 caracteres para el campo de Meta",
      "subtitulo": "apoyo breve bajo el titular",
      "copy_primario": "texto del anuncio en PAS, <=125 caracteres, gancho en las 5 primeras palabras, termina invitando a ${DESTINO}",
      "cta": "Pruébalo gratis",
      "angulo_hook": "PAS | prueba social | aspiracional | directo"
    }
  ]
}
Exactamente 3 variantes.`;
}

function parsearVariantes(txt: string): VarianteAnuncio[] {
  const data = extraerJSON(txt) as { variantes?: unknown[] };
  const variantes: VarianteAnuncio[] = (data.variantes ?? []).slice(0, 3).map((v) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return {
      titular: recortar(o.titular, 80),
      titular_meta: recortar(o.titular_meta || o.titular, 40),
      subtitulo: recortar(o.subtitulo, 90),
      copy_primario: recortar(o.copy_primario, 125),
      cta: recortar(o.cta || "Pruébalo gratis", 20),
      angulo_hook: recortar(o.angulo_hook || "PAS", 30),
    };
  });
  if (variantes.length === 0) throw new Error("La IA no devolvió variantes de anuncio.");
  return variantes;
}

function ensamblarRecomendacion(opts: OpcionesAnuncio, objetivo: ObjetivoAnuncio, variantes: VarianteAnuncio[]): RecomendacionAnuncio {
  return {
    angulo: opts.angulo,
    objetivo,
    destino: DESTINO,
    color: opts.color ?? "dark",
    variantes,
    publico: ANGULOS[opts.angulo].publico,
    presupuesto: PRESUPUESTO_TEST,
    nota: NOTA_HONESTA,
  };
}

/** Genera una recomendación de anuncio pagado (3 variantes) para un ángulo/objetivo. */
export async function generarRecomendacionAnuncio(opts: OpcionesAnuncio): Promise<RecomendacionAnuncio> {
  const def = ANGULOS[opts.angulo];
  const objetivo = opts.objetivo ?? "trafico";
  const prompt = construirPromptAnuncio(def, objetivo, opts.contexto, false);
  const res = await anthropic.messages.create({ model: MODEL, max_tokens: 900, messages: [{ role: "user", content: prompt }] });
  const txt = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return ensamblarRecomendacion(opts, objetivo, parsearVariantes(txt));
}

export type MimeImagenAnuncio = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export interface OpcionesAnuncioFoto extends OpcionesAnuncio {
  /** Imagen propia del cliente en base64 (sin el prefijo data:). */
  imagenBase64: string;
  imagenMime: MimeImagenAnuncio;
}

/** Como generarRecomendacionAnuncio, pero la IA OBSERVA la foto propia del cliente
 *  (multimodal) y escribe los textos acordes a lo que se ve. La imagen del creativo
 *  es la foto del cliente (la monta la ruta), aquí solo generamos el copy. */
export async function generarRecomendacionAnuncioConFoto(opts: OpcionesAnuncioFoto): Promise<RecomendacionAnuncio> {
  const def = ANGULOS[opts.angulo];
  const objetivo = opts.objetivo ?? "trafico";
  const prompt = construirPromptAnuncio(def, objetivo, opts.contexto, true);
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 900,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: opts.imagenMime, data: opts.imagenBase64 } },
        { type: "text", text: prompt },
      ],
    }],
  });
  const txt = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return ensamblarRecomendacion(opts, objetivo, parsearVariantes(txt));
}
