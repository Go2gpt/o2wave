"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface PaginaPendiente {
  fb_page_id: string;
  fb_page_nombre: string;
  ig_username: string | null;
  ig_user_id: string | null;
}

interface Detalle {
  fb_page_id: string;
  fb_page_nombre: string;
  foto_url: string | null;
  seguidores: number | null;
  ig_username: string | null;
  ig_seguidores: number | null;
  ig_foto_url: string | null;
  ultimo_post: { mensaje: string | null; fecha: string | null; imagen: string | null } | null;
}

const nf = new Intl.NumberFormat("es-ES");

export default function SeleccionarPagina({ paginas }: { paginas: PaginaPendiente[] }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [detalles, setDetalles] = useState<Record<string, Detalle>>({});
  const [cargandoDet, setCargandoDet] = useState<string | null>(null);
  const [conectando, setConectando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verDetalle = async (fbPageId: string) => {
    if (abierta === fbPageId) { setAbierta(null); return; }
    setAbierta(fbPageId);
    setError(null);
    if (detalles[fbPageId]) return;
    setCargandoDet(fbPageId);
    try {
      const res = await fetch(`/api/social/pagina-detalle?fb_page_id=${encodeURIComponent(fbPageId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo leer la Página");
      setDetalles((d) => ({ ...d, [fbPageId]: data as Detalle }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error leyendo la Página");
      setAbierta(null);
    } finally {
      setCargandoDet(null);
    }
  };

  const conectar = async (fbPageId: string) => {
    setConectando(fbPageId);
    setError(null);
    try {
      const res = await fetch("/api/social/conectar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fb_page_id: fbPageId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo conectar");
      // Si quedan más Páginas pendientes, recarga la lista para poder conectar
      // otra sin repetir el login; si no, vuelve a Perfil con el aviso de éxito.
      if (data.restantes && data.restantes > 0) {
        router.replace("/perfil/conectar");
        router.refresh();
      } else {
        router.push("/perfil?social_connected=1");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al conectar");
      setConectando(null);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-5 py-8">
      <div className="bg-white rounded-2xl p-5 shadow-sm" style={{ border: "2px solid #e5e7eb" }}>
        <h1 className="font-black text-gray-900 text-lg">Elige la Página a conectar</h1>
        <p className="text-xs font-semibold text-gray-400 mt-0.5">Select the Page to connect</p>
        <p className="text-sm text-gray-500 mt-2 leading-relaxed">
          Estas son las Páginas de Facebook que administras. Elige una para publicar en ella
          (y en su cuenta de Instagram vinculada) desde o2Wave.
        </p>
        <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">
          These are the Facebook Pages you manage. Choose one to publish to it (and its linked
          Instagram account) from o2Wave.
        </p>

        {error && (
          <div className="mt-3 rounded-xl px-3 py-2 text-sm font-medium"
            style={{ backgroundColor: "#fef2f2", color: "#b91c1c" }}>{error}</div>
        )}

        <div className="mt-4 space-y-3">
          {paginas.map((p) => {
            const det = detalles[p.fb_page_id];
            const abiertaEsta = abierta === p.fb_page_id;
            return (
              <div key={p.fb_page_id} className="rounded-xl overflow-hidden"
                style={{ border: "1px solid #e5e7eb" }}>
                <div className="p-3" style={{ backgroundColor: "#f9fafb" }}>
                  <div className="flex items-start gap-3">
                    {det?.foto_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={det.foto_url} alt="" className="w-11 h-11 rounded-full flex-shrink-0 object-cover"
                        style={{ border: "1px solid #e5e7eb" }} />
                    ) : (
                      <div className="w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center text-lg"
                        style={{ backgroundColor: "#fff3e0", color: "#b9791a" }}>📄</div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-gray-900 truncate">{p.fb_page_nombre}</p>
                      {/* ID de la Página VISIBLE (requisito de la revisión de Meta) */}
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        <span className="font-semibold">ID de la Página / Page ID:</span>{" "}
                        <span className="font-mono">{p.fb_page_id}</span>
                      </p>
                      {p.ig_username && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          Instagram: <span className="font-semibold">@{p.ig_username}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-3">
                    <button onClick={() => verDetalle(p.fb_page_id)}
                      disabled={cargandoDet === p.fb_page_id}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-50"
                      style={{ backgroundColor: "#fff", color: "#b9791a", border: "1px solid #f9d9a8" }}>
                      {cargandoDet === p.fb_page_id ? "Cargando…" : abiertaEsta ? "Ocultar detalles" : "Ver detalles / View page details"}
                    </button>
                    <button onClick={() => conectar(p.fb_page_id)}
                      disabled={conectando !== null}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg text-white disabled:opacity-50 ml-auto"
                      style={{ backgroundColor: "#f9b23b" }}>
                      {conectando === p.fb_page_id ? "Conectando…" : "Conectar esta Página / Connect"}
                    </button>
                  </div>
                </div>

                {/* Detalle: identidad + contenido leído de la Página (pages_read_engagement) */}
                {abiertaEsta && det && (
                  <div className="px-3 py-3 border-t" style={{ borderColor: "#e5e7eb", backgroundColor: "#fffdf9" }}>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                      Contenido de la Página / Page content
                    </p>
                    <div className="mt-2 flex items-center gap-3">
                      {det.foto_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={det.foto_url} alt="" className="w-9 h-9 rounded-full object-cover" />
                      )}
                      <div className="text-xs text-gray-700">
                        <p className="font-bold">{det.fb_page_nombre}</p>
                        <p className="text-gray-500">ID: <span className="font-mono">{det.fb_page_id}</span></p>
                        {det.seguidores != null && (
                          <p className="text-gray-500">{nf.format(det.seguidores)} seguidores / followers</p>
                        )}
                      </div>
                    </div>

                    {det.ig_username && (
                      <div className="mt-2 flex items-center gap-3">
                        {det.ig_foto_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={det.ig_foto_url} alt="" className="w-9 h-9 rounded-full object-cover" />
                        )}
                        <div className="text-xs text-gray-700">
                          <p className="font-bold">@{det.ig_username}</p>
                          <p className="text-gray-500">Instagram Business{det.ig_seguidores != null ? ` · ${nf.format(det.ig_seguidores)} seguidores` : ""}</p>
                        </div>
                      </div>
                    )}

                    {det.ultimo_post ? (
                      <div className="mt-3 rounded-lg p-2.5" style={{ backgroundColor: "#f9fafb", border: "1px solid #e5e7eb" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Última publicación / Latest post</p>
                        <div className="mt-1.5 flex gap-2.5">
                          {det.ultimo_post.imagen && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={det.ultimo_post.imagen} alt="" className="w-14 h-14 rounded-md object-cover flex-shrink-0" />
                          )}
                          <div className="min-w-0 text-xs text-gray-600">
                            {det.ultimo_post.fecha && (
                              <p className="text-gray-400">{new Date(det.ultimo_post.fecha).toLocaleDateString("es-ES")}</p>
                            )}
                            {det.ultimo_post.mensaje && <p className="line-clamp-3 mt-0.5">{det.ultimo_post.mensaje}</p>}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-gray-400">Sin publicaciones recientes para mostrar.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <a href="/perfil" className="mt-5 block text-center text-xs font-semibold text-gray-400">
          Cancelar / Cancel
        </a>
      </div>
    </div>
  );
}
