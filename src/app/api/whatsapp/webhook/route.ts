import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase-admin";
import { esBaja, telefonoOculto } from "@/lib/whatsapp/optin";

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
 * POST → mensajes entrantes. Si el texto es "BAJA" (sin distinguir mayúsculas
 *        ni espacios) marca opt_out=true para ese teléfono. NO responde con
 *        mensajes salientes (por ahora).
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

  // Teléfonos (E.164 sin "+", tal cual llegan en `from`) que piden la baja.
  const bajas = new Set<string>();
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "messages") continue;
      for (const m of change.value?.messages || []) {
        const texto = m.type === "button" ? m.button?.text : m.text?.body;
        if (m.from && /^\d{6,15}$/.test(m.from) && esBaja(texto)) bajas.add(m.from);
      }
    }
  }

  if (bajas.size) {
    try {
      const admin = createAdminClient();
      for (const telefono of Array.from(bajas)) {
        // upsert: si escribe BAJA alguien sin fila, queda registrado como baja
        // (consentimiento=false) para no escribirle nunca.
        const { data: fila } = await admin
          .from("whatsapp_optin").select("id").eq("telefono", telefono).maybeSingle();
        const { error } = fila
          ? await admin.from("whatsapp_optin").update({ opt_out: true }).eq("telefono", telefono)
          : await admin.from("whatsapp_optin").insert({
              telefono, consentimiento: false, opt_out: true, origen: "webhook-baja",
            });
        if (error) console.error(`whatsapp baja [${telefonoOculto(telefono)}]:`, error.message);
        else console.log(`whatsapp baja registrada [${telefonoOculto(telefono)}]`);
      }
    } catch (e) {
      console.error("whatsapp webhook:", e instanceof Error ? e.message : e);
    }
  }

  // Siempre 200 a Meta (si no, reintenta y acaba desactivando el webhook).
  return NextResponse.json({ ok: true });
}
