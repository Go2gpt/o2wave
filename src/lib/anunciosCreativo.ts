import { bannerMarca, type BannerVariante } from "@/lib/composeImage";
import type { AnguloAnuncio, VarianteAnuncio } from "@/lib/anuncios";

/**
 * Render del CREATIVO de un anuncio pagado (modo anuncio, pieza 1).
 * Reutiliza bannerMarca con el look oscuro de o2Wave: fondo #101010, titular crema,
 * botón CTA naranja y firma "O²Wave" (O² verde #93bf30 + Wave naranja #F5A61C).
 * Buenas prácticas: un solo foco (titular), poco texto, 1 CTA claro.
 */

/** Pill corta por ángulo: deja claro a quién le habla el anuncio. */
const PILL_ANGULO: Record<AnguloAnuncio, string> = {
  generico: "IA para tus redes",
  ong: "Para ONGs",
  autonomo: "Para tu negocio",
  creador: "Para crecer en redes",
};

/** Formatos de anuncio: 4:5 = feed, 9:16 = stories/reels. */
export type FormatoAnuncio = "4:5" | "9:16";

export interface CreativoOpciones {
  angulo: AnguloAnuncio;
  variante: Pick<VarianteAnuncio, "titular" | "subtitulo" | "cta">;
  formato?: FormatoAnuncio;
  color?: BannerVariante;
  destino?: string;
}

export async function renderCreativoAnuncio(o: CreativoOpciones): Promise<Buffer> {
  return bannerMarca({
    aspectRatio: o.formato ?? "4:5",
    variante: o.color ?? "dark",
    pill: PILL_ANGULO[o.angulo] ?? "",
    titulo: o.variante.titular,
    subtitulo: o.variante.subtitulo || null,
    cta: o.variante.cta || "Pruébalo gratis",
    marcaO2Wave: { destino: o.destino ?? "o2wave.app" },
  });
}
