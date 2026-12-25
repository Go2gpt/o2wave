import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { descifrarToken } from "@/lib/crypto-tokens";
import { publicarCarruselEnInstagram } from "@/lib/meta/publish";

export const maxDuration = 300;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Publicación ÚNICA del carrusel de lanzamiento de o2Wave en las dos cuentas de
 * Go2 (@o2wave.app y go2.bcn, esta etiquetando a @o2wave.app). Lo dispara una
 * GitHub Action programada para el 27/12/2026 ~10:00 Madrid (09:00 UTC).
 *
 * Idempotente por cuenta: usa el índice único (cuenta_id, semana_inicio) de
 * autopost_posts con una fecha-cerrojo fija; inserta la fila de bloqueo ANTES de
 * publicar, así una re-ejecución NO vuelve a publicar. Aislado del autopost vivo.
 */

// Fecha-cerrojo (idempotencia). No es cuándo se publica (eso lo marca la Action),
// sino la clave única que evita doble publicación por cuenta.
const CERROJO = "2026-12-27";
// Guard: no publicar por accidente antes de la fecha de lanzamiento.
const NO_ANTES_DE = new Date("2026-12-27T00:00:00Z");

// Base pública de las imágenes. OJO: se usa el dominio APEX, NO SITE_URL.
// www.o2wave.app hace 301 a o2wave.app y Meta NO sigue redirects al descargar
// la imagen del contenedor → el apex devuelve 200 image/png directo.
const IMG_BASE = "https://o2wave.app";
// 7 diapositivas 4:5 servidas como estáticos públicos (public/lanzamiento/*).
const IMAGENES = [
  "01-portada", "02-publicar", "03-programar", "04-contador", "05-impulsa", "06-ymas", "07-cta",
].map((n) => `${IMG_BASE}/lanzamiento/${n}.png`);

const CAPTION_O2 = `o2Wave ahora publica por ti 🌊

Crea tu contenido con IA, conéctalo a tus redes y déjalo programado.

✅ Publica directo en Instagram y Facebook
🗓️ Programa tus posts y elige en qué cuenta salen
📈 Contador de seguidores con gráfico de crecimiento
💶 Impulsa un post como anuncio, desde unos pocos euros

ℹ️ La publicación automática es en Instagram y Facebook. En las demás redes, compartes con un toque.

Pensado para ONG, empresas y personas que comunican mejor.
Empieza gratis en o2wave.app

#o2Wave #RedesSociales #IA #ONG #ComunicaciónDigital`;

const CAPTION_GO2 = `Os presentamos @o2wave.app 🌊

La herramienta que hemos creado en Generación o² para que cualquier ONG, empresa o persona cree, publique y programe sus redes desde un solo sitio, con ayuda de IA.

✅ Publica directo en Instagram y Facebook
🗓️ Programa y elige cuenta
📈 Mide tu crecimiento
💶 Impulsa tus publicaciones

ℹ️ La publicación automática es en Instagram y Facebook. En las demás redes, compartes con un toque.

Descúbrelo en o2wave.app y síguenos en @o2wave.app

#o2Wave #GeneraciónO2 #ONG #RedesSociales #IA`;

// handle de autopost_cuentas → caption.
const DESTINOS: { handle: string; caption: string }[] = [
  { handle: "o2wave.app", caption: CAPTION_O2 },
  { handle: "go2.bcn", caption: CAPTION_GO2 },
];

export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (Date.now() < NO_ANTES_DE.getTime()) {
    return NextResponse.json({ ok: false, error: `Aún no es la fecha de lanzamiento (${CERROJO}).` }, { status: 425 });
  }

  const admin = createAdminClient();
  const ahora = new Date().toISOString();
  const salida: { cuenta: string; estado: string; url?: string; error?: string }[] = [];

  for (const { handle, caption } of DESTINOS) {
    // Resolver la cuenta por ig_username o etiqueta.
    const { data: cuenta } = await admin
      .from("autopost_cuentas")
      .select("id, etiqueta, ig_username, ig_user_id, token_cifrado, activo")
      .or(`ig_username.eq.${handle},etiqueta.eq.${handle}`)
      .eq("activo", true)
      .maybeSingle();

    if (!cuenta || !cuenta.ig_user_id || !cuenta.token_cifrado) {
      salida.push({ cuenta: handle, estado: "sin_cuenta", error: "Cuenta no encontrada, sin IG o sin token." });
      continue;
    }

    // Idempotencia: insertar la fila-cerrojo ANTES de publicar.
    const { data: lock, error: lockErr } = await admin
      .from("autopost_posts")
      .insert({
        cuenta_id: cuenta.id,
        estado: "publishing",
        perfil_publicacion: "lanzamiento",
        texto: caption,
        imagen_url: IMAGENES[0],
        red: "instagram",
        semana_inicio: CERROJO,
        aprobado_at: ahora,
      })
      .select("id")
      .maybeSingle();

    if (lockErr || !lock) {
      // Choque con el índice único (cuenta_id, semana_inicio): ya se procesó.
      const { data: prev } = await admin
        .from("autopost_posts")
        .select("estado, ig_post_url")
        .eq("cuenta_id", cuenta.id).eq("semana_inicio", CERROJO).maybeSingle();
      salida.push({ cuenta: handle, estado: prev?.estado === "published" ? "ya_publicado" : "en_curso_o_fallido", url: prev?.ig_post_url ?? undefined });
      continue;
    }

    // Publicar el carrusel.
    const res = await publicarCarruselEnInstagram(cuenta.ig_user_id, descifrarToken(cuenta.token_cifrado), IMAGENES, caption);

    if (res.ok) {
      await admin.from("autopost_posts").update({
        estado: "published", ig_post_id: res.id ?? null, ig_post_url: res.url ?? null,
        publicado_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq("id", lock.id);
      salida.push({ cuenta: handle, estado: "publicado", url: res.url });
    } else {
      // Marcar como fallido pero LIBERAR el cerrojo (semana_inicio=null) para poder reintentar.
      await admin.from("autopost_posts").update({
        estado: "failed", ultimo_error: (res.error ?? "fallo").slice(0, 300),
        semana_inicio: null, updated_at: new Date().toISOString(),
      }).eq("id", lock.id);
      salida.push({ cuenta: handle, estado: "fallo", error: res.error });
    }
  }

  console.log(`cron carrusel-lanzamiento: ${JSON.stringify(salida)}`);
  const algunFallo = salida.some((s) => s.estado === "fallo" || s.estado === "sin_cuenta");
  return NextResponse.json({ ok: !algunFallo, salida }, { status: algunFallo ? 500 : 200 });
}
