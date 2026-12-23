/**
 * Envío por WhatsApp Cloud API (WABA) — solo servidor. Fase A (first-party).
 *
 * Dos vías, por la regla de Meta:
 *  - enviarPlantilla(): mensaje de PLANTILLA pre-aprobada. Única vía para iniciar
 *    conversación o escribir fuera de la ventana de 24h.
 *  - enviarTexto(): texto libre. SOLO válido dentro de las 24h desde el último
 *    mensaje del usuario; si no, Meta lo rechaza. Úsese para responder.
 *
 * ⚠️ Antes de enviar a cualquier persona hace falta OPT-IN registrado. Esta capa
 * NO comprueba el opt-in: eso se valida en quien llame (el consentimiento vive en
 * el perfil/alta). Enviar sin opt-in es motivo de suspensión de la WABA por Meta.
 *
 * NO enchufado a ninguna ruta todavía: a la espera del token de la WABA.
 */

import {
  WABA_GRAPH,
  WABA_LANG,
  wabaToken,
  wabaPhoneNumberId,
  wabaConfigurado,
} from "@/lib/whatsapp/config";

export interface ResultadoWaba {
  ok: boolean;
  /** wamid.* del mensaje aceptado por Meta. */
  messageId?: string;
  error?: string;
}

/** Normaliza a E.164 sin el "+" (lo que espera el campo `to` de la Cloud API). */
export function normalizarTelefono(tel: string, prefijoPais = "34"): string | null {
  const limpio = (tel || "").replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (!/^\d{6,15}$/.test(limpio)) return null;
  // Si ya trae prefijo internacional lo dejamos; si parece nacional ES (9 díg.)
  // le anteponemos el prefijo del país.
  if (limpio.length === 9 && prefijoPais) return `${prefijoPais}${limpio}`;
  return limpio;
}

/** Loguea el body crudo de Meta y construye el Error (code/subcode/fbtrace). */
function wabaError(status: number, json: unknown): Error {
  const e = (json as { error?: Record<string, unknown> })?.error || {};
  console.error(`WABA POST [${status}]:`, JSON.stringify(e));
  const cod = e.code ? ` (code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""})` : "";
  return new Error(`${(e.message as string) || `WABA error (${status})`}${cod}`);
}

/** POST JSON + Bearer a /{PHONE_NUMBER_ID}/messages. */
async function wabaPost(payload: Record<string, unknown>): Promise<{ messages?: { id: string }[] }> {
  const res = await fetch(`${WABA_GRAPH}/${wabaPhoneNumberId()}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${wabaToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  const json = await res.json();
  if (!res.ok || json?.error) throw wabaError(res.status, json);
  return json;
}

/**
 * Envía una PLANTILLA aprobada. `variables` rellena los {{1}}, {{2}}… del cuerpo
 * en orden. `lang` por defecto el de la plantilla aprobada (es).
 */
export async function enviarPlantilla(
  tel: string,
  plantilla: string,
  variables: string[] = [],
  lang: string = WABA_LANG,
): Promise<ResultadoWaba> {
  if (!wabaConfigurado()) return { ok: false, error: "WABA no configurada (falta token / phone number id)." };
  const to = normalizarTelefono(tel);
  if (!to) return { ok: false, error: `Teléfono no válido: ${tel}` };

  const components = variables.length
    ? [{ type: "body", parameters: variables.map((text) => ({ type: "text", text })) }]
    : undefined;

  try {
    const json = await wabaPost({
      to,
      type: "template",
      template: { name: plantilla, language: { code: lang }, ...(components ? { components } : {}) },
    });
    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Envía TEXTO libre. SOLO funciona dentro de la ventana de 24h desde el último
 * mensaje del usuario; fuera de ella Meta lo rechaza (usar enviarPlantilla).
 */
export async function enviarTexto(tel: string, texto: string): Promise<ResultadoWaba> {
  if (!wabaConfigurado()) return { ok: false, error: "WABA no configurada (falta token / phone number id)." };
  const to = normalizarTelefono(tel);
  if (!to) return { ok: false, error: `Teléfono no válido: ${tel}` };

  try {
    const json = await wabaPost({
      to,
      type: "text",
      text: { preview_url: false, body: texto },
    });
    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
