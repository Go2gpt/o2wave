import { META_GRAPH } from "@/lib/meta/config";
import { descifrarToken } from "@/lib/crypto-tokens";

/**
 * Publicación en Meta Graph API. Instagram exige un flujo en 2 pasos (crear
 * contenedor → publicar); Facebook publica directo. La API NO hace cross-post
 * FB↔IG (eso es la UI de Business Suite): aquí hacemos fan-out explícito.
 * Solo servidor.
 */

const MAX_IG_BYTES = 8 * 1024 * 1024; // IG: imágenes <= 8 MB

export interface ResultadoRed { ok: boolean; id?: string; url?: string; error?: string }
export interface ResultadoPublicacion { facebook?: ResultadoRed; instagram?: ResultadoRed }

export interface CuentaPublicable {
  fb_page_id: string | null;
  ig_user_id: string | null;      // IG Business Account ID (~17 díg., de instagram_business_account)
  token_cifrado: string;          // page token FB — publica en FB Y en la IG vinculada
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Construye el error tras loguear el body crudo de Meta (code/subcode/fbtrace). */
function graphError(verbo: string, base: string, path: string, status: number, json: unknown): Error {
  const e = (json as { error?: Record<string, unknown> })?.error || {};
  // El body crudo suele traer más que el mensaje resumido (error_subcode,
  // error_user_title/msg, fbtrace_id) — clave para diagnosticar permisos IG.
  console.error(`Graph ${verbo} ${base}${path} [${status}]:`, JSON.stringify(e));
  const cod = e.code ? ` (code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""})` : "";
  return new Error(`${(e.message as string) || `Graph ${verbo} ${path} (${status})`}${cod}`);
}

async function graphPost<T>(path: string, params: Record<string, string>, base = META_GRAPH): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const json = await res.json();
  if (!res.ok || json?.error) throw graphError("POST", base, path, res.status, json);
  return json as T;
}

async function graphGet<T>(path: string, params: Record<string, string>, base = META_GRAPH): Promise<T> {
  const res = await fetch(`${base}${path}?${new URLSearchParams(params).toString()}`, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok || json?.error) throw graphError("GET", base, path, res.status, json);
  return json as T;
}

/** Chequeo ligero de la imagen para IG (tipo + tamaño). No valida aspecto. */
export async function validarImagenParaIG(imageUrl: string): Promise<string | null> {
  if (!/^https:\/\//i.test(imageUrl)) return "La imagen debe servirse por HTTPS público.";
  try {
    const head = await fetch(imageUrl, { method: "HEAD" });
    const tipo = head.headers.get("content-type") || "";
    const len = Number(head.headers.get("content-length") || "0");
    if (tipo && !/image\/(jpe?g|png)/i.test(tipo)) return `Formato no soportado por IG: ${tipo}`;
    if (len && len > MAX_IG_BYTES) return "La imagen supera los 8 MB permitidos por IG.";
  } catch { /* si el HEAD falla, dejamos que Meta valide al crear el contenedor */ }
  return null;
}

/**
 * Publica en Instagram vía graph.facebook.com con el PAGE TOKEN (setup
 * "Instagram API with Facebook Login"): contenedor → poll → media_publish.
 * `igUserId` es la IG Business Account ID (~17 díg.) vinculada a la Página.
 */
export async function publicarEnInstagram(
  igUserId: string, pageToken: string, imageUrl: string, caption: string,
): Promise<ResultadoRed> {
  try {
    const invalida = await validarImagenParaIG(imageUrl);
    if (invalida) return { ok: false, error: invalida };

    const cont = await graphPost<{ id: string }>(`/${igUserId}/media`, {
      image_url: imageUrl, caption, access_token: pageToken,
    });

    // Poll del contenedor hasta FINISHED (o ERROR). ~60s máx.
    let estado = "";
    for (let i = 0; i < 30; i++) {
      await dormir(2000);
      const st = await graphGet<{ status_code: string }>(`/${cont.id}`, { fields: "status_code", access_token: pageToken });
      estado = st.status_code;
      if (estado === "FINISHED") break;
      if (estado === "ERROR" || estado === "EXPIRED") return { ok: false, error: `Contenedor IG en estado ${estado}` };
    }
    if (estado !== "FINISHED") return { ok: false, error: "El contenedor de IG no quedó listo a tiempo." };

    const pub = await graphPost<{ id: string }>(`/${igUserId}/media_publish`, {
      creation_id: cont.id, access_token: pageToken,
    });

    let url: string | undefined;
    try {
      const perma = await graphGet<{ permalink: string }>(`/${pub.id}`, { fields: "permalink", access_token: pageToken });
      url = perma.permalink;
    } catch { /* permalink es opcional */ }

    return { ok: true, id: pub.id, url };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo IG" };
  }
}

/**
 * Publica un CARRUSEL en Instagram (2–10 imágenes): un contenedor hijo por
 * imagen (is_carousel_item=true) → poll de cada hijo → contenedor padre
 * (media_type=CAROUSEL, children=ids) → poll → media_publish. Mismo Page token.
 * Las imágenes deben servirse por HTTPS público (Meta las descarga).
 */
export async function publicarCarruselEnInstagram(
  igUserId: string, pageToken: string, imageUrls: string[], caption: string,
): Promise<ResultadoRed> {
  try {
    if (imageUrls.length < 2 || imageUrls.length > 10) {
      return { ok: false, error: "Un carrusel admite de 2 a 10 imágenes." };
    }
    for (const u of imageUrls) {
      const invalida = await validarImagenParaIG(u);
      if (invalida) return { ok: false, error: `Imagen no válida (${u}): ${invalida}` };
    }

    // 1. Un contenedor hijo por imagen; poll de cada uno hasta FINISHED.
    const childIds: string[] = [];
    for (const image_url of imageUrls) {
      const child = await graphPost<{ id: string }>(`/${igUserId}/media`, {
        image_url, is_carousel_item: "true", access_token: pageToken,
      });
      let estado = "";
      for (let i = 0; i < 30; i++) {
        await dormir(2000);
        const st = await graphGet<{ status_code: string }>(`/${child.id}`, { fields: "status_code", access_token: pageToken });
        estado = st.status_code;
        if (estado === "FINISHED") break;
        if (estado === "ERROR" || estado === "EXPIRED") return { ok: false, error: `Hijo del carrusel en estado ${estado}` };
      }
      if (estado !== "FINISHED") return { ok: false, error: "Un hijo del carrusel no quedó listo a tiempo." };
      childIds.push(child.id);
    }

    // 2. Contenedor padre CAROUSEL con los hijos; poll hasta FINISHED.
    const parent = await graphPost<{ id: string }>(`/${igUserId}/media`, {
      media_type: "CAROUSEL", children: childIds.join(","), caption, access_token: pageToken,
    });
    let estadoP = "";
    for (let i = 0; i < 30; i++) {
      await dormir(2000);
      const st = await graphGet<{ status_code: string }>(`/${parent.id}`, { fields: "status_code", access_token: pageToken });
      estadoP = st.status_code;
      if (estadoP === "FINISHED") break;
      if (estadoP === "ERROR" || estadoP === "EXPIRED") return { ok: false, error: `Contenedor carrusel en estado ${estadoP}` };
    }
    if (estadoP !== "FINISHED") return { ok: false, error: "El carrusel no quedó listo a tiempo." };

    // 3. Publicar.
    const pub = await graphPost<{ id: string }>(`/${igUserId}/media_publish`, { creation_id: parent.id, access_token: pageToken });
    let url: string | undefined;
    try {
      const perma = await graphGet<{ permalink: string }>(`/${pub.id}`, { fields: "permalink", access_token: pageToken });
      url = perma.permalink;
    } catch { /* permalink opcional */ }
    return { ok: true, id: pub.id, url };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo carrusel IG" };
  }
}

/** Publica en una Página de Facebook: /photos si hay imagen, /feed si no. */
export async function publicarEnFacebook(
  pageId: string, token: string, imageUrl: string | null, message: string,
): Promise<ResultadoRed> {
  try {
    if (imageUrl) {
      const r = await graphPost<{ id: string; post_id?: string }>(`/${pageId}/photos`, {
        url: imageUrl, message, access_token: token,
      });
      const postId = r.post_id || r.id;
      return { ok: true, id: postId, url: `https://www.facebook.com/${postId}` };
    }
    const r = await graphPost<{ id: string }>(`/${pageId}/feed`, { message, access_token: token });
    return { ok: true, id: r.id, url: `https://www.facebook.com/${r.id}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo FB" };
  }
}

/**
 * Publica un Reel en Instagram: contenedor con media_type=REELS + video_url →
 * poll (el vídeo tarda más en procesarse) → media_publish. Mismo page token.
 */
export async function publicarReelEnInstagram(
  igUserId: string, pageToken: string, videoUrl: string, caption: string,
): Promise<ResultadoRed> {
  try {
    if (!/^https:\/\//i.test(videoUrl)) return { ok: false, error: "El vídeo debe servirse por HTTPS público." };
    const cont = await graphPost<{ id: string }>(`/${igUserId}/media`, {
      media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true", access_token: pageToken,
    });
    // Poll del contenedor hasta FINISHED (vídeo: hasta ~3 min).
    let estado = "";
    for (let i = 0; i < 60; i++) {
      await dormir(3000);
      const st = await graphGet<{ status_code: string }>(`/${cont.id}`, { fields: "status_code", access_token: pageToken });
      estado = st.status_code;
      if (estado === "FINISHED") break;
      if (estado === "ERROR" || estado === "EXPIRED") return { ok: false, error: `Contenedor Reel IG en estado ${estado}` };
    }
    if (estado !== "FINISHED") return { ok: false, error: "El Reel de IG no quedó listo a tiempo." };

    const pub = await graphPost<{ id: string }>(`/${igUserId}/media_publish`, { creation_id: cont.id, access_token: pageToken });
    let url: string | undefined;
    try {
      const perma = await graphGet<{ permalink: string }>(`/${pub.id}`, { fields: "permalink", access_token: pageToken });
      url = perma.permalink;
    } catch { /* permalink opcional */ }
    return { ok: true, id: pub.id, url };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo Reel IG" };
  }
}

/** Publica un vídeo en una Página de Facebook (/videos con file_url). */
export async function publicarReelEnFacebook(
  pageId: string, token: string, videoUrl: string, description: string,
): Promise<ResultadoRed> {
  try {
    const r = await graphPost<{ id: string }>(`/${pageId}/videos`, { file_url: videoUrl, description, access_token: token });
    return { ok: true, id: r.id, url: `https://www.facebook.com/${r.id}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo vídeo FB" };
  }
}

/** Publica un Reel en la(s) red(es) de una cuenta (fan-out). `red`: fb|ig|ambas. */
export async function publicarReel(
  cuenta: CuentaPublicable,
  reel: { videoUrl: string; caption: string; red: string },
): Promise<ResultadoPublicacion> {
  const out: ResultadoPublicacion = {};
  const quiere = (r: string) => reel.red === r || reel.red === "ambas";
  const pageToken = descifrarToken(cuenta.token_cifrado);
  if (quiere("facebook") && cuenta.fb_page_id) {
    out.facebook = await publicarReelEnFacebook(cuenta.fb_page_id, pageToken, reel.videoUrl, reel.caption);
  }
  if (quiere("instagram") && cuenta.ig_user_id) {
    out.instagram = await publicarReelEnInstagram(cuenta.ig_user_id, pageToken, reel.videoUrl, reel.caption);
  }
  return out;
}

/**
 * Publica una pieza en la(s) red(es) indicadas de una cuenta (fan-out).
 * `red`: 'facebook' | 'instagram' | 'ambas'. IG requiere imagen.
 */
export async function publicarPieza(
  cuenta: CuentaPublicable,
  pieza: { texto: string; imagenUrl: string | null; red: string },
): Promise<ResultadoPublicacion> {
  const out: ResultadoPublicacion = {};
  const quiere = (r: string) => pieza.red === r || pieza.red === "ambas";
  // El MISMO Page token publica en FB y en la IG vinculada (graph.facebook.com).
  const pageToken = descifrarToken(cuenta.token_cifrado);

  if (quiere("facebook") && cuenta.fb_page_id) {
    out.facebook = await publicarEnFacebook(cuenta.fb_page_id, pageToken, pieza.imagenUrl, pieza.texto);
  }
  if (quiere("instagram") && cuenta.ig_user_id) {
    out.instagram = pieza.imagenUrl
      ? await publicarEnInstagram(cuenta.ig_user_id, pageToken, pieza.imagenUrl, pieza.texto)
      : { ok: false, error: "Instagram requiere una imagen." };
  }
  return out;
}

/**
 * Publica una Story en Instagram: contenedor con media_type=STORIES + image_url
 * (o video_url) → poll → media_publish. Mismo flujo y Page token que post/reel.
 *
 * ⚠️ LÍMITE DE LA API: las stories publicadas por API NO admiten stickers
 * interactivos (menciones clicables, encuestas, enlaces, música, ubicación):
 * solo suben la imagen/vídeo con el texto que ya lleve IMPRESO. El caption se
 * ignora en stories. Para menciones clicables, sigue siendo publicación manual.
 */
export async function publicarStoryEnInstagram(
  igUserId: string, pageToken: string, mediaUrl: string, esVideo = false,
): Promise<ResultadoRed> {
  try {
    if (!/^https:\/\//i.test(mediaUrl)) {
      return { ok: false, error: `El ${esVideo ? "vídeo" : "la imagen"} de la story debe servirse por HTTPS público.` };
    }
    if (!esVideo) {
      const invalida = await validarImagenParaIG(mediaUrl);
      if (invalida) return { ok: false, error: invalida };
    }

    const params: Record<string, string> = { media_type: "STORIES", access_token: pageToken };
    if (esVideo) params.video_url = mediaUrl; else params.image_url = mediaUrl;
    const cont = await graphPost<{ id: string }>(`/${igUserId}/media`, params);

    // Poll del contenedor hasta FINISHED (el vídeo tarda más que la imagen).
    const maxIntentos = esVideo ? 60 : 30;
    const esperaMs = esVideo ? 3000 : 2000;
    let estado = "";
    for (let i = 0; i < maxIntentos; i++) {
      await dormir(esperaMs);
      const st = await graphGet<{ status_code: string }>(`/${cont.id}`, { fields: "status_code", access_token: pageToken });
      estado = st.status_code;
      if (estado === "FINISHED") break;
      if (estado === "ERROR" || estado === "EXPIRED") return { ok: false, error: `Contenedor Story IG en estado ${estado}` };
    }
    if (estado !== "FINISHED") return { ok: false, error: "La Story de IG no quedó lista a tiempo." };

    const pub = await graphPost<{ id: string }>(`/${igUserId}/media_publish`, { creation_id: cont.id, access_token: pageToken });
    let url: string | undefined;
    try {
      const perma = await graphGet<{ permalink: string }>(`/${pub.id}`, { fields: "permalink", access_token: pageToken });
      url = perma.permalink;
    } catch { /* permalink opcional (las stories no siempre lo devuelven) */ }
    return { ok: true, id: pub.id, url };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fallo Story IG" };
  }
}

/**
 * Publica una Story de una cuenta. Por ahora SOLO Instagram (las stories de
 * Página de Facebook usan endpoints distintos; se añadirán aparte si hace falta).
 */
export async function publicarStory(
  cuenta: CuentaPublicable,
  story: { mediaUrl: string; esVideo?: boolean },
): Promise<ResultadoPublicacion> {
  const out: ResultadoPublicacion = {};
  if (cuenta.ig_user_id) {
    const pageToken = descifrarToken(cuenta.token_cifrado);
    out.instagram = await publicarStoryEnInstagram(cuenta.ig_user_id, pageToken, story.mediaUrl, story.esVideo ?? false);
  }
  return out;
}
