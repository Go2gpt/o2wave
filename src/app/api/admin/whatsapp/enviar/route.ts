import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAudit";
import { wabaEnabled, wabaConfigurado } from "@/lib/whatsapp/config";
import { enviarPlantilla } from "@/lib/whatsapp/send";
import { telefonoE164, telefonoOculto } from "@/lib/whatsapp/optin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Plantillas permitidas (las 4 base de docs/whatsapp-plantillas-base.md). */
const PLANTILLAS = new Set([
  "go2_optin_confirmacion",
  "go2_evento_aviso",
  "go2_novedad_blog",
  "go2_acompanamiento_recordatorio",
]);

/**
 * POST /api/admin/whatsapp/enviar — envío MANUAL de UNA plantilla a UN teléfono.
 * Solo admin (requireAdmin: sesión + profiles.es_admin, como el resto de /api/admin).
 *
 * Body: { plantilla: "go2_evento_aviso", telefono: "+34600111222", variables: ["Ana", …] }
 *
 * Candados, en orden (si falla uno, NO se envía):
 *  1. WABA_ENABLED encendido y credenciales WABA presentes.
 *  2. Plantilla en la lista permitida.
 *  3. Teléfono E.164 válido.
 *  4. Opt-in registrado: fila en whatsapp_optin con consentimiento=true y opt_out=false.
 *
 * No hay ningún disparador automático que llame a esta ruta.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!wabaEnabled()) {
    return NextResponse.json({ error: "WhatsApp desactivado (WABA_ENABLED)" }, { status: 503 });
  }
  if (!wabaConfigurado()) {
    return NextResponse.json({ error: "WABA no configurada" }, { status: 503 });
  }

  let body: { plantilla?: unknown; telefono?: unknown; variables?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const plantilla = typeof body.plantilla === "string" ? body.plantilla.trim() : "";
  if (!PLANTILLAS.has(plantilla)) {
    return NextResponse.json({ error: "Plantilla no permitida" }, { status: 400 });
  }
  const telefono = telefonoE164(body.telefono);
  if (!telefono) {
    return NextResponse.json({ error: "Teléfono no válido (E.164, p. ej. +34600111222)" }, { status: 400 });
  }
  const variables = body.variables ?? [];
  if (!Array.isArray(variables) || !variables.every((v) => typeof v === "string" && v.trim())) {
    return NextResponse.json({ error: "variables debe ser una lista de textos no vacíos" }, { status: 400 });
  }

  const { data: optin, error: errOptin } = await auth.admin
    .from("whatsapp_optin")
    .select("consentimiento, opt_out")
    .eq("telefono", telefono)
    .maybeSingle();
  if (errOptin) return NextResponse.json({ error: errOptin.message }, { status: 500 });
  if (!optin || !optin.consentimiento || optin.opt_out) {
    return NextResponse.json({ error: "Sin opt-in vigente para ese teléfono: no se envía" }, { status: 403 });
  }

  // enviarPlantilla espera el número con prefijo internacional; le pasamos "+…".
  const res = await enviarPlantilla(`+${telefono}`, plantilla, variables as string[]);

  await logAdminAction(
    auth.admin, auth.adminId, "whatsapp_enviar", auth.adminId,
    `${plantilla} → ${telefonoOculto(telefono)} · ${res.ok ? `ok ${res.messageId ?? ""}` : `error: ${res.error}`}`,
  );

  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 502 });
  return NextResponse.json({ ok: true, messageId: res.messageId });
}
