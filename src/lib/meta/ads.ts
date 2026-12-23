import { META_GRAPH } from "@/lib/meta/config";

/**
 * Motor de anuncios pagados (Marketing API de Meta). Crea el anuncio completo
 * —campaña + conjunto (público + presupuesto) + creativo + anuncio— SIEMPRE en
 * estado PAUSED, para que NADA gaste hasta que el usuario confirme el importe y
 * se active explícitamente. Solo servidor.
 *
 * Token: necesita un USER TOKEN (o token de usuario del sistema) con permiso
 * `ads_management` sobre la cuenta publicitaria. El page token de publicar NO
 * sirve aquí. El id de cuenta es de la forma `act_123...`.
 */

/** POST form-encoded a la Graph/Marketing API. Lanza con el error de Meta. */
async function mPost<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${META_GRAPH}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const json = await res.json();
  if (!res.ok || json?.error) {
    const e = (json as { error?: Record<string, unknown> })?.error || {};
    console.error(`Marketing POST ${path} [${res.status}]:`, JSON.stringify(e));
    const extra = (e.error_user_msg as string) || (e.message as string) || `Marketing POST ${path} (${res.status})`;
    throw new Error(extra);
  }
  return json as T;
}

/** Mapea el objetivo del modo anuncio a la configuración de Meta. */
function configObjetivo(objetivo: string): { objective: string; optimization_goal: string; cta: string } {
  switch (objetivo) {
    case "registros":
      return { objective: "OUTCOME_TRAFFIC", optimization_goal: "LINK_CLICKS", cta: "SIGN_UP" };
    case "alcance":
      return { objective: "OUTCOME_AWARENESS", optimization_goal: "REACH", cta: "LEARN_MORE" };
    case "clics":
    default:
      return { objective: "OUTCOME_TRAFFIC", optimization_goal: "LINK_CLICKS", cta: "LEARN_MORE" };
  }
}

export interface DatosLanzamiento {
  nombre: string;                // nombre interno (campaña/conjunto/anuncio)
  objetivo: string;             // "clics" | "registros" | "alcance"
  // Creatividad
  pageId: string;               // Página de FB que respalda el anuncio
  imageHash?: string;           // creativo: image_hash subido a /adimages (PREFERENTE)
  imageUrl?: string;            // creativo: URL HTTPS pública (fallback si no hay hash)
  link: string;                 // destino del anuncio (web)
  textoPrincipal: string;       // texto principal (cuerpo)
  titular: string;              // titular (headline del enlace)
  descripcionEnlace?: string;   // descripción del enlace (opcional)
  // Público
  paises: string[];             // p. ej. ["ES"]
  edadMin: number;
  edadMax: number;
  interesesIds?: string[];      // ids de intereses de Meta (opcional; sin ellos = público amplio)
  // Presupuesto de PRUEBA
  presupuestoTotalCents: number; // importe total en céntimos (25 € = 2500)
  dias: number;                  // duración en días
  // Transparencia DSA (obligatorio para anuncios que se entregan en la UE):
  // quién se beneficia y quién paga el anuncio. Por defecto, Generación o2.
  // Para anuncios de clientes (futuro) hay que poner la entidad del cliente.
  dsaBeneficiary?: string;
  dsaPayor?: string;
}

/**
 * Sube el PNG del creativo (en base64) a la biblioteca de imágenes de la cuenta
 * publicitaria y devuelve su `image_hash`, que es lo que Meta pide en el creativo.
 * Es la vía robusta (no depende de que la imagen esté en una URL pública accesible
 * por los servidores de Meta).
 */
export async function subirImagenCreativo(
  adAccountId: string, userToken: string, pngBase64: string,
): Promise<string> {
  const acct = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const res = await mPost<{ images?: Record<string, { hash?: string; url?: string }> }>(
    `/${acct}/adimages`,
    { bytes: pngBase64, access_token: userToken },
  );
  const primera = res.images && Object.values(res.images)[0];
  if (!primera?.hash) throw new Error("Meta no devolvió el hash de la imagen del creativo.");
  return primera.hash;
}

export interface BorradorAnuncio {
  campaignId: string;
  adsetId: string;
  creativeId: string;
  adId: string;
  adsManagerUrl: string;
}

/**
 * Crea el anuncio completo en PAUSA (borrador real en Meta). No gasta nada:
 * todo queda PAUSED hasta llamar a `activarAnuncio`.
 */
export async function crearBorradorAnuncio(
  adAccountId: string, userToken: string, d: DatosLanzamiento,
): Promise<BorradorAnuncio> {
  const acct = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const cfg = configObjetivo(d.objetivo);

  // 1) Campaña (PAUSED). Anuncio de producto normal → sin categorías especiales.
  const campaign = await mPost<{ id: string }>(`/${acct}/campaigns`, {
    name: `${d.nombre} — campaña`,
    objective: cfg.objective,
    status: "PAUSED",
    special_ad_categories: JSON.stringify([]),
    // Meta exige declararlo cuando el presupuesto va en el conjunto (no en la
    // campaña): false = cada conjunto usa su presupuesto, sin compartir el 20 %.
    is_adset_budget_sharing_enabled: "false",
    access_token: userToken,
  });

  // 2) Conjunto de anuncios: público + presupuesto (lifetime) + ventana temporal.
  const inicio = Math.floor(Date.now() / 1000) + 300;            // +5 min
  const fin = inicio + Math.max(1, d.dias) * 24 * 60 * 60;       // +N días
  const targeting: Record<string, unknown> = {
    geo_locations: { countries: d.paises.length ? d.paises : ["ES"] },
    age_min: d.edadMin,
    age_max: d.edadMax,
  };
  if (d.interesesIds && d.interesesIds.length) {
    targeting.flexible_spec = [{ interests: d.interesesIds.map((id) => ({ id })) }];
  }
  // Meta obliga a declarar el Advantage+ audience (0 = usar nuestro público tal
  // cual; 1 = dejar que Meta lo amplíe). Lo fijamos en 0 para control del test.
  targeting.targeting_automation = { advantage_audience: 0 };
  const adset = await mPost<{ id: string }>(`/${acct}/adsets`, {
    name: `${d.nombre} — conjunto`,
    campaign_id: campaign.id,
    status: "PAUSED",
    billing_event: "IMPRESSIONS",
    optimization_goal: cfg.optimization_goal,
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    lifetime_budget: String(d.presupuestoTotalCents),
    start_time: new Date(inicio * 1000).toISOString(),
    end_time: new Date(fin * 1000).toISOString(),
    targeting: JSON.stringify(targeting),
    // DSA (UE): beneficiario y pagador del anuncio. Obligatorio para entrega en la UE.
    dsa_beneficiary: d.dsaBeneficiary || "Generación o2",
    dsa_payor: d.dsaPayor || "Generación o2",
    access_token: userToken,
  });

  // 3) Creativo: anuncio de enlace con imagen (object_story_spec sobre la Página).
  // Preferimos image_hash (imagen ya subida a la biblioteca de la cuenta); si no,
  // caemos a picture con una URL pública.
  const linkData: Record<string, unknown> = {
    message: d.textoPrincipal,
    link: d.link,
    name: d.titular,
    call_to_action: { type: cfg.cta, value: { link: d.link } },
  };
  if (d.imageHash) linkData.image_hash = d.imageHash;
  else if (d.imageUrl) linkData.picture = d.imageUrl;
  if (d.descripcionEnlace) linkData.description = d.descripcionEnlace;
  const creative = await mPost<{ id: string }>(`/${acct}/adcreatives`, {
    name: `${d.nombre} — creativo`,
    object_story_spec: JSON.stringify({ page_id: d.pageId, link_data: linkData }),
    access_token: userToken,
  });

  // 4) Anuncio (PAUSED).
  const ad = await mPost<{ id: string }>(`/${acct}/ads`, {
    name: `${d.nombre} — anuncio`,
    adset_id: adset.id,
    creative: JSON.stringify({ creative_id: creative.id }),
    status: "PAUSED",
    access_token: userToken,
  });

  const adsManagerUrl = `https://business.facebook.com/adsmanager/manage/campaigns?act=${acct.replace("act_", "")}&selected_campaign_ids=${campaign.id}`;
  return { campaignId: campaign.id, adsetId: adset.id, creativeId: creative.id, adId: ad.id, adsManagerUrl };
}

/**
 * Activa un borrador ya creado (pone campaña + conjunto + anuncio en ACTIVE).
 * A partir de aquí Meta PUEDE empezar a gastar: llamar SOLO tras confirmar el
 * importe con el usuario.
 */
export async function activarAnuncio(
  userToken: string, ids: { campaignId: string; adsetId: string; adId: string },
): Promise<void> {
  await mPost(`/${ids.campaignId}`, { status: "ACTIVE", access_token: userToken });
  await mPost(`/${ids.adsetId}`, { status: "ACTIVE", access_token: userToken });
  await mPost(`/${ids.adId}`, { status: "ACTIVE", access_token: userToken });
}

/** Pausa un anuncio en marcha (freno de emergencia): pone la campaña en PAUSED. */
export async function pausarAnuncio(userToken: string, campaignId: string): Promise<void> {
  await mPost(`/${campaignId}`, { status: "PAUSED", access_token: userToken });
}
