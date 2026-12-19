/**
 * Configuración de la integración con WhatsApp Cloud API (WABA) — Fase A:
 * una WABA central de Generación o2 (first-party), igual que el autopost Fase 1.
 *
 * NO enchufado todavía: a la espera de que se cree la WABA en Meta y se genere
 * el token permanente (System User). Solo servidor.
 *
 * Variables de entorno (se configuran cuando exista la WABA):
 *   WABA_TOKEN             → token permanente del System User (Bearer).
 *   WABA_PHONE_NUMBER_ID   → Phone Number ID del número registrado.
 *   WABA_ID                → ID de la WhatsApp Business Account.
 *   WABA_ENABLED           → "1"/"true" interruptor global (como AUTOPOST_ENABLED).
 */

// Reutilizamos la versión de Graph del módulo meta para no tener dos fuentes.
import { META_GRAPH_VERSION } from "@/lib/meta/config";

export const WABA_GRAPH = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

/** Idioma por defecto de las plantillas (debe coincidir con el aprobado en Meta). */
export const WABA_LANG = "es";

/** .trim() defensivo: un salto de línea al pegar la env rompe el Bearer. */
export function wabaToken(): string {
  return (process.env.WABA_TOKEN || "").trim();
}
export function wabaPhoneNumberId(): string {
  return (process.env.WABA_PHONE_NUMBER_ID || "").trim();
}
export function wabaId(): string {
  return (process.env.WABA_ID || "").trim();
}

/** ¿Está encendido el envío por WhatsApp? Interruptor global. */
export function wabaEnabled(): boolean {
  const v = (process.env.WABA_ENABLED || "").toLowerCase();
  return v === "1" || v === "true";
}

/** ¿Están las credenciales mínimas de la WABA configuradas? */
export function wabaConfigurado(): boolean {
  return !!wabaToken() && !!wabaPhoneNumberId();
}
