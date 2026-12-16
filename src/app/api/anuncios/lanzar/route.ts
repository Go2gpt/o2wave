import { NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAudit";
import { ANGULOS, type AnguloAnuncio } from "@/lib/anuncios";
import { renderCreativoAnuncio, type FormatoAnuncio } from "@/lib/anunciosCreativo";
import { crearBorradorAnuncio, subirImagenCreativo } from "@/lib/meta/ads";
import {
  adsLanzamientoConfigurado, getAdAccountId, getAdsUserToken,
  parseEdad, parsePaises, resolverPageId,
} from "@/lib/meta/adsConfig";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Modo anuncio AUTOMÁTICO — paso 1: crea el anuncio completo en Meta (campaña +
 * conjunto + creativo + anuncio) SIEMPRE en PAUSA. No gasta nada: el borrador nace
 * PAUSED y solo se activa (y por tanto solo empieza a gastar) desde /api/anuncios/activar,
 * tras la confirmación explícita del importe en la pantalla.
 *
 * Solo admin. La cuenta publicitaria, el token y la Página salen de variables de
 * entorno / de la cuenta conectada; nunca van cableados.
 */

const FORMATOS: FormatoAnuncio[] = ["4:5", "9:16"];

function esAngulo(v: unknown): v is AnguloAnuncio {
  return typeof v === "string" && v in ANGULOS;
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!adsLanzamientoConfigurado()) {
    return NextResponse.json(
      { error: "Falta configurar META_AD_ACCOUNT_ID y META_ADS_USER_TOKEN." },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (!esAngulo(body.angulo)) return NextResponse.json({ error: "Perfil de anuncio no válido" }, { status: 400 });
  const angulo = body.angulo;
  const objetivo = typeof body.objetivo === "string" ? body.objetivo : "trafico";
  const formato = FORMATOS.includes(body.formato as FormatoAnuncio) ? (body.formato as FormatoAnuncio) : "4:5";

  const v = (body.variante ?? {}) as Record<string, unknown>;
  const titularImagen = String(v.titular ?? "").trim().slice(0, 120);
  const subtitulo = String(v.subtitulo ?? "").trim().slice(0, 140);
  const cta = String(v.cta ?? "Pruébalo gratis").trim().slice(0, 24);
  const copyPrimario = String(v.copy_primario ?? "").trim().slice(0, 125);
  const titularMeta = String(v.titular_meta ?? v.titular ?? "").trim().slice(0, 40);
  if (!titularImagen) return NextResponse.json({ error: "Falta el titular" }, { status: 400 });
  if (!copyPrimario) return NextResponse.json({ error: "Falta el texto principal" }, { status: 400 });

  const pub = (body.publico ?? {}) as Record<string, unknown>;
  const { min: edadMin, max: edadMax } = parseEdad(String(pub.edad ?? "18-65"));
  const paises = parsePaises(String(pub.ubicacion ?? "España"));

  const pre = (body.presupuesto ?? {}) as Record<string, unknown>;
  const importeEur = Math.max(0, Number(String(pre.importe_recomendado ?? pre.importe ?? 0).replace(",", ".")) || 0);
  const dias = Math.max(1, parseInt(String(pre.dias ?? 0), 10) || 0);
  if (importeEur < 1) return NextResponse.json({ error: "El importe total debe ser al menos 1 €." }, { status: 400 });
  const presupuestoTotalCents = Math.round(importeEur * 100);

  const destino = (typeof body.destino === "string" && body.destino.trim()) || "o2wave.app";
  const link = /^https?:\/\//.test(destino) ? destino : `https://${destino}`;
  const color = (typeof body.color === "string" ? body.color : "dark") as "dark" | "light";

  try {
    const pageId = await resolverPageId(auth.admin);
    if (!pageId) {
      return NextResponse.json(
        { error: "No hay Página de Facebook disponible (ni META_ADS_PAGE_ID ni cuenta de autopost activa)." },
        { status: 400 },
      );
    }

    // 1) Renderiza el creativo en servidor (mismo motor que el modo anuncio asistido).
    const png = await renderCreativoAnuncio({
      angulo, formato, color,
      variante: { titular: titularImagen, subtitulo, cta },
      destino,
    });

    // 2) Sube la imagen a la biblioteca de la cuenta → image_hash.
    const adAccountId = getAdAccountId();
    const userToken = getAdsUserToken();
    const imageHash = await subirImagenCreativo(adAccountId, userToken, png.toString("base64"));

    // 3) Crea el borrador completo en PAUSA.
    const nombre = `o2Wave · ${ANGULOS[angulo].etiqueta} · ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
    const borrador = await crearBorradorAnuncio(adAccountId, userToken, {
      nombre,
      objetivo,
      pageId,
      imageHash,
      link,
      textoPrincipal: copyPrimario,
      titular: titularMeta || titularImagen,
      paises,
      edadMin,
      edadMax,
      presupuestoTotalCents,
      dias,
    });

    await logAdminAction(
      auth.admin, auth.adminId, "anuncio_borrador_creado", auth.adminId,
      `${nombre} · ${importeEur}€/${dias}d · campaña ${borrador.campaignId}`,
    );

    return NextResponse.json({
      ok: true,
      borrador,
      // Para el paso de confirmación de importe en la UI.
      resumen: {
        importeEur,
        dias,
        eurDia: Number((importeEur / dias).toFixed(2)),
        paises,
        edad: `${edadMin}-${edadMax}`,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo crear el borrador del anuncio";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
