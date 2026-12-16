export type Plan = "free" | "basico" | "pro" | "enterprise";
export type TipoEntidad =
  | "ong"
  | "pyme"
  | "autonomo"
  | "ong_pequena"
  | "ong_mediana"
  | "empresa"
  | "particular";
export type RedSocial = "Instagram" | "Facebook" | "X" | "LinkedIn" | "TikTok" | "WhatsApp";
export type FormatoInstagram = "Post 1080×1080" | "Story 9:16";
export type Tono = "Motivador" | "Informativo" | "Cercano" | "Urgente";

// --- Suscripciones (Stripe) ---
// Modelo vigente (v3.0, 2026-09-03): free / pro (4,90€) / pro_nonprofit (1,99€).
// Los ids ong_pequena/ong_mediana/earlybird/standard son LEGACY (sin usuarios de
// pago; ong_pequena sigue actuando como alias del tier gratuito). Se conservan en
// el tipo para no romper los mapas de etiquetas de los paneles admin/emails.
export type PlanActual = "free" | "pro" | "pro_nonprofit" | "ong_pequena" | "ong_mediana" | "earlybird" | "standard";
export type PlanCiclo = "mensual" | "anual";
export type PlanEstado = "activa" | "cancelada" | "suspendida" | "trial";

export interface Profile {
  id: string;
  email: string;
  nombre_entidad?: string;
  tipo_entidad?: TipoEntidad;
  sector?: string;
  web_url?: string;
  plan: Plan;
  onboarding_complete: boolean;
  created_at: string;
  // Stripe / suscripción
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  plan_actual?: PlanActual | null;
  plan_ciclo?: PlanCiclo | null;
  plan_estado?: PlanEstado | null;
  plan_periodo_fin?: string | null;
  posts_gratis_usados?: number | null;
}

// --- Proyectos propios vs colaboraciones (v2.4) ---
export interface ProyectoPropio {
  nombre: string;
  cifra_clave: string | null;
  resumen_visual: string;
  framing_correcto: string;
  matiz: string | null;
}
export type TipoRelacion = "colaboracion" | "apoyo_puntual";
export interface Colaboracion {
  entidad: string;
  url: string | null;
  proyecto: string;
  pais: string;
  framing_correcto: string;
  framing_prohibido: string;
  cifra_clave: string | null;
  descripcion_imagen_base: string;
  tipo_relacion: TipoRelacion;
  recurrente: boolean;
  /** Fotos REALES de la entidad (web/Insta). Las colaboraciones NUNCA usan foto
   *  inventada por IA: si hay fotos reales se usa una, si no se usa un banner. */
  imagenes_reales?: string[];
}

export interface BrandIdentity {
  id: string;
  user_id: string;
  colores: string[];
  tipografia?: string;
  estilo?: string;
  logo_url?: string;
  web_url?: string;
  raw_analysis?: Record<string, unknown>;
}

export interface GeneratedPost {
  id: string;
  user_id: string;
  red_social: RedSocial;
  formato?: FormatoInstagram;
  texto: string;
  imagen_url?: string;
  tema: string;
  tono: string;
  tipo_entidad?: TipoEntidad;
  nombre_entidad?: string;
  guion_tiktok?: GuionTikTok | null;
  foto_integrada?: boolean | null; // imagen generada integrando una foto del usuario (Pro)
  // Modo "Solo texto": variantes del copy por idioma (es/ca/en) y tono. Si está presente, es un post solo-texto (sin imagen).
  variantes_texto?: Record<string, Record<string, string>> | null;
  created_at: string;
}

export interface GuionSegmento {
  tiempo: string;
  voz: string;
  accion: string;
}
export interface GuionPlano {
  numero: number;
  descripcion: string;
}
export interface GuionTikTok {
  titular: string;
  guion: GuionSegmento[];
  planos: GuionPlano[];
  hashtags: string[];
  audio_sugerido: string;
  // Parámetros de generación, para poder regenerar con los mismos ajustes.
  params?: { duracion: string; tono: string; entorno: string };
}

export interface FechaUsuario {
  id: string;
  user_id: string;
  mes: number;
  dia: number;
  nombre: string;
  descripcion: string | null;
  recurrente: boolean;
  ano_especifico: number | null;
  created_at: string;
}

export type PackFuente = "dia_clave" | "fecha_usuario" | "ia_sugerencia";

export interface PackDia {
  fecha: string;
  nombre_dia: string;
  tipo: string;            // "instagram" | "facebook" | "tiktok"
  tipo_contenido?: string; // "conversacion" | "actualidad" | "dia_mundial" | "propio" | "colaboracion" — decide banner vs foto
  tema: string;
  imagen_url?: string | null;
  imagen_limpia_url?: string | null; // imagen sin titular horneado (para recomponer)
  titular?: string;
  texto: string;
  hashtags?: string[];
  prompt_imagen?: string | null;
  guion_tiktok?: GuionTikTok | null;
  fuente: PackFuente;
}

export interface PackContenido {
  dias: PackDia[];
}

export interface PackSemanal {
  id: string;
  user_id: string;
  fecha_inicio: string;
  pdf_url: string | null;
  contenido: PackContenido;
  email_enviado: boolean;
  created_at: string;
}

export interface KeyDate {
  id: string;
  nombre: string;
  fecha: string;
  sector: string[];
  descripcion?: string;
  tipo: string;
}

export interface ContentFormData {
  nombreOrganizacion: string;
  tipoOrganizacion: TipoEntidad;
  redSocial: RedSocial;
  formatoInstagram?: FormatoInstagram;
  entornoTikTok?: string;
  duracionTikTok?: string;
  tonoTikTok?: string;
  tema: string;
  tono: Tono;
  incluirHashtags: boolean;
  incluirEmojis: boolean;
}
