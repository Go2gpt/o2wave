import { NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAudit";
import { activarAnuncio } from "@/lib/meta/ads";
import { adsLanzamientoConfigurado, getAdsUserToken } from "@/lib/meta/adsConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Modo anuncio AUTOMÁTICO — paso 2: ACTIVA un borrador ya creado. A partir de aquí
 * Meta PUEDE empezar a gastar el presupuesto. Por eso exige `confirmarImporte: true`
 * (lo pone la UI tras enseñar el importe al usuario y que pulse «Confirmar»). Sin
 * esa confirmación explícita NO se activa nada.
 *
 * Solo admin.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!adsLanzamientoConfigurado()) {
    return NextResponse.json({ error: "Lanzamiento de anuncios no configurado." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const campaignId = String(body.campaignId ?? "").trim();
  const adsetId = String(body.adsetId ?? "").trim();
  const adId = String(body.adId ?? "").trim();
  if (!campaignId || !adsetId || !adId) {
    return NextResponse.json({ error: "Faltan los ids del borrador" }, { status: 400 });
  }

  // Guardia de dinero: sin confirmación explícita del importe, no se activa.
  if (body.confirmarImporte !== true) {
    return NextResponse.json(
      { error: "Hay que confirmar el importe antes de activar el anuncio." },
      { status: 400 },
    );
  }

  try {
    await activarAnuncio(getAdsUserToken(), { campaignId, adsetId, adId });
    const importe = body.importeEur != null ? `${body.importeEur}€` : "importe confirmado";
    await logAdminAction(
      auth.admin, auth.adminId, "anuncio_activado", auth.adminId,
      `campaña ${campaignId} · ${importe}`,
    );
    return NextResponse.json({ ok: true, estado: "ACTIVE" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo activar el anuncio";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
