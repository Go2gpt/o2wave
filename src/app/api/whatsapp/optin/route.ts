import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { telefonoE164, telefonoOculto } from "@/lib/whatsapp/optin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/whatsapp/optin — registra (o renueva) el opt-in de avisos de Go2
 * por WhatsApp.
 *
 * Body: { telefono: "+34600111222", origen?: "web-contacto" | "app-alta" | …,
 *         consentimiento: true }
 *
 * - El teléfono debe venir en E.164 (con "+"). Se guarda sin "+".
 * - `consentimiento` tiene que ser true EXPLÍCITO (casilla marcada por la persona).
 * - Si el número se había dado de baja (opt_out=true), un nuevo opt-in explícito
 *   lo reactiva (opt_out=false).
 * - NO envía ningún mensaje (ni la plantilla de confirmación): eso se decide
 *   aparte, con el endpoint admin y las plantillas aprobadas.
 *
 * Pendiente (ver docs/whatsapp-cableado-REPORTE.md): decidir la fuente real de
 * opt-in (formularios CF7 de la web / alta en la app) y protegerla contra abuso
 * (captcha o secreto compartido) antes de exponerla públicamente.
 */
export async function POST(request: NextRequest) {
  let body: { telefono?: unknown; origen?: unknown; consentimiento?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const telefono = telefonoE164(body.telefono);
  if (!telefono) {
    return NextResponse.json(
      { error: "Teléfono no válido: usa formato internacional E.164 (p. ej. +34600111222)" },
      { status: 400 },
    );
  }
  if (body.consentimiento !== true) {
    return NextResponse.json({ error: "Falta el consentimiento explícito" }, { status: 400 });
  }
  const origen = typeof body.origen === "string" ? body.origen.trim().slice(0, 80) || null : null;

  const admin = createAdminClient();
  const { error } = await admin
    .from("whatsapp_optin")
    .upsert(
      { telefono, origen, consentimiento: true, opt_out: false },
      { onConflict: "telefono" },
    );

  if (error) {
    console.error(`whatsapp optin [${telefonoOculto(telefono)}]:`, error.message);
    return NextResponse.json({ error: "No se pudo registrar el opt-in" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
