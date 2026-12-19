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
 *         consentimiento: true, website?: "" (honeypot, dejar vacío) }
 *
 * - El teléfono debe venir en E.164 (con "+"). Se guarda sin "+".
 * - `consentimiento` tiene que ser true EXPLÍCITO (casilla marcada por la persona).
 * - Si el número se había dado de baja (opt_out=true), un nuevo opt-in explícito
 *   lo reactiva (opt_out=false).
 * - NO envía ningún mensaje (ni la plantilla de confirmación): eso se decide
 *   aparte, con el endpoint admin y las plantillas aprobadas.
 *
 * BLINDAJE (defensa en profundidad, no rompe nada):
 *   1) Secreto compartido OPCIONAL: si `WABA_OPTIN_SECRET` está en el entorno,
 *      se exige la cabecera `x-optin-secret`. Mientras no esté esa env, el
 *      endpoint sigue abierto (aún no se ha decidido la fuente real de opt-in:
 *      CF7 web / alta app). Poner la env es el interruptor para cerrarlo del
 *      todo el día que se cablee la fuente.
 *   2) Límite por IP (en memoria, por instancia): freno básico contra abuso.
 *   3) Honeypot (`website`): campo señuelo que una persona nunca rellena.
 */

// --- Límite por IP -----------------------------------------------------------
// En memoria, por instancia: suficiente para una ONG de bajo tráfico. Se
// reinicia en cada despliegue y no es un límite distribuido; es un freno, no
// una muralla. Para algo más fuerte, el secreto compartido del punto 1.
const VENTANA_MS = 10 * 60 * 1000; // 10 min
const MAX_POR_VENTANA = 5;
const accesos = new Map<string, number[]>();

function ipDe(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const primera = fwd.split(",")[0];
    if (primera) return primera.trim();
  }
  return request.headers.get("x-real-ip")?.trim() || "desconocida";
}

function superaLimite(ip: string): boolean {
  const ahora = Date.now();
  const previos = (accesos.get(ip) || []).filter((t) => ahora - t < VENTANA_MS);
  previos.push(ahora);
  accesos.set(ip, previos);
  // Limpieza oportunista para que el Map no crezca sin fin.
  if (accesos.size > 5000) {
    for (const [clave, marcas] of Array.from(accesos)) {
      if (marcas.every((t) => ahora - t >= VENTANA_MS)) accesos.delete(clave);
    }
  }
  return previos.length > MAX_POR_VENTANA;
}

export async function POST(request: NextRequest) {
  // 1) Secreto compartido opcional.
  const secreto = (process.env.WABA_OPTIN_SECRET || "").trim();
  if (secreto && request.headers.get("x-optin-secret")?.trim() !== secreto) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // 2) Límite por IP.
  if (superaLimite(ipDe(request))) {
    return NextResponse.json(
      { error: "Demasiadas peticiones, prueba más tarde" },
      { status: 429 },
    );
  }

  let body: {
    telefono?: unknown;
    origen?: unknown;
    consentimiento?: unknown;
    website?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  // 3) Honeypot: si el señuelo viene relleno, es un bot → 200 sin guardar nada.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true });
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
