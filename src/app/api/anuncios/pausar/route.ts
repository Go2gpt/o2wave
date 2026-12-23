import { NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAudit";
import { pausarAnuncio } from "@/lib/meta/ads";
import { adsLanzamientoConfigurado, getAdsUserToken } from "@/lib/meta/adsConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Modo anuncio AUTOMÁTICO — freno de emergencia: pausa una campaña en marcha
 * (la deja en PAUSED → deja de gastar). Solo admin.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!adsLanzamientoConfigurado()) {
    return NextResponse.json({ error: "Lanzamiento de anuncios no configurado." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const campaignId = String(body.campaignId ?? "").trim();
  if (!campaignId) return NextResponse.json({ error: "Falta campaignId" }, { status: 400 });

  try {
    await pausarAnuncio(getAdsUserToken(), campaignId);
    await logAdminAction(auth.admin, auth.adminId, "anuncio_pausado", auth.adminId, `campaña ${campaignId}`);
    return NextResponse.json({ ok: true, estado: "PAUSED" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo pausar el anuncio";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
