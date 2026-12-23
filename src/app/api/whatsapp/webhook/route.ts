import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase-admin";
import { esBaja, esAlta, telefonoOculto } from "@/lib/whatsapp/optin";
import { enviarTexto } from "@/lib/whatsapp/send";
import { wabaEnabled } from "@/lib/whatsapp/config";

/** Textos de la respuesta automática (dentro de la ventana de 24h). */
const RESP_BAJA = "Hecho ✅ No recibirás más avisos de Go2. Escribe ALTA si quieres volver a recibirlos.";
const RESP_ALTA = "Listo ✅ Te hemos reactivado: volverás a recibir los avisos de Generación o2. Escribe BAJA (en mayúsculas) para darte de baja cuando quieras.";
const RESP_OTRO = "Hola 👋 Soy o2wave, por aquí Generación o2 (Go2) envía sus avisos. Escribe BAJA (en mayúsculas) para dejar de recibirlos.";
/** Si quien escribe YA está de baja (opt_out), primero debe reactivarse con ALTA. */
const RESP_REACTIVAR = "Estás dado de baja de los mensajes de Go2 por WhatsApp. Para volver a recibirlos y poder hablar por aquí, escribe ALTA (en mayúsculas).";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Webhook de WhatsApp Cloud API (app "o2Wave Avisos").
 *
 * ⚠️ ENV PENDIENTE EN RENDER:
 *   WABA_VERIFY_TOKEN  → cadena secreta que se inventa Sebas y pega TAMBIÉN en
 *                        Meta (App → WhatsApp → Configuración → Webhook →
 *                        "Token de verificación"). Sin ella el GET responde 403
 *                        y Meta no puede verificar el webhook.
 *   WABA_APP_SECRET    → (recomendado) clave secreta de la app "o2Wave Avisos".
 *                        Si está, se valida la firma X-Hub-Signature-256 de cada
 *                        POST; si no está, se acepta sin firmar (solo hace bajas).
 *
 * GET  → verificación de Meta (hub.mode=subscribe + hub.verify_token).
 * POST → mensajes entrantes. "BAJA" marca opt_out=true; "ALTA" reactiva
 *        (opt_out=false, consentimiento=true); cualquier otro texto no toca el
 *        opt-in. En los tres casos responde con un texto automático (texto libre,
 *        válido en la ventana de 24h) si WABA_ENABLED está encendido.
 */

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const mode = p.get("hub.mode");
  const token = p.get("hub.verify_token");
  const challenge = p.get("hub.challenge");
  const esperado = (process.env.WABA_VERIFY_TOKEN || "").trim();

  if (mode === "subscribe" && esperado && token === esperado && challenge) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

/** Valida X-Hub-Signature-256 si hay WABA_APP_SECRET. */
function firmaValida(raw: string, firma: string | null): boolean {
  const secret = (process.env.WABA_APP_SECRET || "").trim();
  if (!secret) return true; // sin secreto configurado no se puede validar
  if (!firma?.startsWith("sha256=")) return false;
  const esperado = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(firma.slice(7));
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface MensajeEntrante {
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
}
interface PayloadWebhook {
  object?: string;
  entry?: { changes?: { field?: string; value?: { messages?: MensajeEntrante[] } }[] }[];
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!firmaValida(raw, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Firma no válida", { status: 401 });
  }

  let payload: PayloadWebhook;
  try {
    payload = JSON.parse(raw);
  } catch {
    // Meta reintenta si no recibe 200; un cuerpo roto no se arregla reintentando.
    return NextResponse.json({ ok: true });
  }
  if (payload.object !== "whatsapp_business_account") return NextResponse.json({ ok: true });

  // Clasifica cada mensaje entrante por teléfono (E.164 sin "+", tal cual llega en
  // `from`). Si llegan varios del mismo número, la última intención gana.
  type Intencion = "baja" | "alta" | "otro";
  const intenciones = new Map<string, Intencion>();
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "messages") continue;
      // Los eventos de estado (sent/delivered/read) llegan en value.statuses, no en
      // value.messages, así que aquí no entran: no hay bucle con nuestras respuestas.
      for (const m of change.value?.messages || []) {
        if (!m.from || !/^\d{6,15}$/.test(m.from)) continue;
        const texto = m.type === "button" ? m.button?.text : m.text?.body;
        intenciones.set(m.from, esBaja(texto) ? "baja" : esAlta(texto) ? "alta" : "otro");
      }
    }
  }

  if (intenciones.size) {
    const admin = createAdminClient();
    for (const [telefono, intencion] of Array.from(intenciones.entries())) {
      // ¿El número ya está de baja? (relevante para "otro": si está de baja y
      // escribe algo que no es ALTA, primero hay que decirle que reactive con ALTA).
      let estaDeBaja = false;
      // 1) Registro en BD (solo BAJA/ALTA cambian el opt-in; "otro" no toca nada).
      try {
        if (intencion === "baja" || intencion === "alta") {
          const optOut = intencion === "baja";
          const origen = optOut ? "webhook-baja" : "webhook-alta";
          const { data: fila } = await admin
            .from("whatsapp_optin").select("id").eq("telefono", telefono).maybeSingle();
          const { error } = fila
            ? await admin.from("whatsapp_optin")
                .update({ opt_out: optOut, consentimiento: !optOut }).eq("telefono", telefono)
            : await admin.from("whatsapp_optin").insert({
                telefono, consentimiento: !optOut, opt_out: optOut, origen,
              });
          if (error) console.error(`whatsapp ${intencion} [${telefonoOculto(telefono)}]:`, error.message);
          else console.log(`whatsapp ${intencion} registrada [${telefonoOculto(telefono)}]`);
        } else {
          const { data: fila } = await admin
            .from("whatsapp_optin").select("opt_out").eq("telefono", telefono).maybeSingle();
          estaDeBaja = !!fila?.opt_out;
          console.log(`whatsapp mensaje [${telefonoOculto(telefono)}]${estaDeBaja ? " (de baja)" : ""}`);
        }
      } catch (e) {
        console.error("whatsapp webhook (bd):", e instanceof Error ? e.message : e);
      }

      // 2) Respuesta automática: texto libre, válido dentro de la ventana de 24h que
      //    abre el propio mensaje del usuario. Solo si el envío WABA está encendido.
      //    Si el número está de baja y no ha escrito ALTA, se le pide reactivar.
      if (wabaEnabled()) {
        const texto =
          intencion === "baja" ? RESP_BAJA :
          intencion === "alta" ? RESP_ALTA :
          estaDeBaja ? RESP_REACTIVAR : RESP_OTRO;
        const r = await enviarTexto(telefono, texto);
        if (!r.ok) console.error(`whatsapp respuesta [${telefonoOculto(telefono)}]:`, r.error);
      }
    }
  }

  // Siempre 200 a Meta (si no, reintenta y acaba desactivando el webhook).
  return NextResponse.json({ ok: true });
}
