/**
 * Opt-in de avisos por WhatsApp (tabla `whatsapp_optin`). Solo servidor.
 *
 * Formato canónico del teléfono en BD: E.164 SIN "+" (solo dígitos), igual que
 * el `to` de la Cloud API y el `from` de los mensajes entrantes del webhook.
 */

/** E.164 estricto: "+" + código de país (no empieza por 0) + hasta 15 dígitos. */
const E164 = /^\+[1-9]\d{6,14}$/;

/**
 * Valida un teléfono en E.164 (con "+", se toleran espacios/guiones/puntos/
 * paréntesis) y lo devuelve en formato canónico (sin "+"). null si no es válido.
 */
export function telefonoE164(tel: unknown): string | null {
  if (typeof tel !== "string") return null;
  const limpio = tel.replace(/[\s()\-.]/g, "");
  if (!E164.test(limpio)) return null;
  return limpio.slice(1);
}

/** ¿El texto entrante es una petición de baja? ("BAJA", " baja ", "B A J A"…) */
export function esBaja(texto: unknown): boolean {
  if (typeof texto !== "string") return false;
  return texto.replace(/\s+/g, "").toUpperCase() === "BAJA";
}

/** ¿El texto entrante es una petición de alta/reactivación? ("ALTA", " alta "…) */
export function esAlta(texto: unknown): boolean {
  if (typeof texto !== "string") return false;
  return texto.replace(/\s+/g, "").toUpperCase() === "ALTA";
}

/** Enmascara un teléfono para logs (no volcar números completos). */
export function telefonoOculto(tel: string): string {
  return tel.length > 4 ? `${"*".repeat(tel.length - 4)}${tel.slice(-4)}` : "****";
}
