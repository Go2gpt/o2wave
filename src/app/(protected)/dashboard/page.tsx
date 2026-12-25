import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { limpiarMarkdown } from "@/lib/formatText";
import { canUseFeature } from "@/lib/plans";
import { calcularProximos, type DiaClave } from "@/lib/categorias";
import Logo from "@/components/Logo";
import Avatar from "@/components/Avatar";
import { obtenerSeguidores } from "@/lib/followers";
import { publicacionDirectaHabilitada } from "@/lib/flags";
import SesionPersistenteToggle from "@/components/SesionPersistenteToggle";


async function deletePost(formData: FormData) {
  "use server";
  const id = formData.get("id") as string;
  if (!id) return;
  const supabase = createClient();
  await supabase.from("generated_posts").delete().eq("id", id);
  revalidatePath("/dashboard");
}

export default async function DashboardPage({ searchParams }: { searchParams: { success?: string } }) {
  const pagoExitoso = searchParams?.success === "1";
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) redirect("/welcome");

  const { data: profile } = await supabase
    .from("profiles").select("*").eq("id", session.user.id).single();

  const { data: keyDates } = await supabase
    .from("key_dates")
    .select("*")
    .gte("fecha", new Date().toISOString().split("T")[0])
    .order("fecha", { ascending: true })
    .limit(3);

  const { data: recentPosts } = await supabase
    .from("generated_posts")
    .select("*")
    .eq("user_id", session.user.id)
    .order("created_at", { ascending: false })
    .limit(3);

  // Saludo neutro: si no hay nombre de entidad, no exponemos el prefijo del email.
  const nombre = profile?.nombre_entidad || "";

  // Logo de la entidad (de brand_identity) para el avatar; si no hay, mostrará iniciales.
  const { data: brand } = await supabase
    .from("brand_identity").select("logo_url").eq("user_id", session.user.id).maybeSingle();
  const avatarProfile = {
    nombre_entidad: profile?.nombre_entidad,
    email: session.user.email,
    logo_url: brand?.logo_url ?? null,
  };

  // Contador de verificaciones pendientes — solo para admins (service role)
  let pendientesAdmin = 0;
  if (profile?.es_admin) {
    const adminCli = createAdminClient();
    const { count } = await adminCli
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("estado_verificacion", "pendiente")
      .not("documento_url", "is", null);
    pendientesAdmin = count ?? 0;
  }

  // Días clave de esta semana (próximos 7 días) para las categorías del usuario
  let eventosSemana = 0;
  const { data: catRows } = await supabase
    .from("categorias_usuario").select("categoria").eq("user_id", session.user.id);
  const catList = (catRows || []).map((c) => c.categoria);
  if (catList.length) {
    const ambitos = profile?.mostrar_dias_espana === false ? ["internacional"] : ["internacional", "espana"];
    const { data: dias } = await supabase
      .from("dias_clave").select("*").in("categoria", catList).in("ambito", ambitos);
    eventosSemana = calcularProximos((dias || []) as DiaClave[]).filter((d) => d.diffDays <= 7).length;
  }
  const subtituloCalendario =
    eventosSemana === 0 ? "No hay eventos esta semana."
    : eventosSemana === 1 ? "1 evento esta semana."
    : `${eventosSemana} eventos esta semana.`;

  // Contador de seguidores: la cuenta con más seguidores del usuario (o de Go2 si admin).
  const cuentasSeg = await obtenerSeguidores({ esAdmin: !!profile?.es_admin, userId: session.user.id });
  const topSeg = cuentasSeg.find((c) => c.actual !== null) ?? null;

  const nextDate = keyDates?.[0];
  const daysUntil = nextDate
    ? Math.ceil((new Date(nextDate.fecha).getTime() - Date.now()) / 86400000)
    : null;

  // Generador diario (sustituye al pack semanal). Se activa en el mismo sitio
  // (perfil#pack-semanal) y usa la misma bandera pack_semanal_activo.
  const generadorActivo = !!profile?.pack_semanal_activo;

  // Conectar cuenta: solo tiene sentido ofrecerlo si el usuario tiene la
  // publicación directa habilitada y aún no ha conectado ninguna cuenta.
  const publicacionDirectaOn = await publicacionDirectaHabilitada(supabase, session.user.id);
  const { count: cuentasSocialesCount } = publicacionDirectaOn
    ? await supabase.from("user_social_accounts").select("*", { count: "exact", head: true }).eq("user_id", session.user.id).eq("activo", true)
    : { count: 0 };
  const necesitaConectarCuenta = publicacionDirectaOn && (cuentasSocialesCount ?? 0) === 0;

  const QUICK_ACTIONS = [
    { href: "/create",   icon: "✨", title: "Crear contenido",          subtitle: "Para todas tus redes sociales.", color: "#f9b23b", bg: "#fff8ef", locked: false },
    { href: "/anuncios", icon: "🚀", title: "Crear contenido impulsado con €", subtitle: "Llega a mucha más gente con un anuncio.", color: "#F5A61C", bg: "#fff3e0", locked: false },
    { href: "/dias",     icon: "📅", title: "Calendario de días clave", subtitle: subtituloCalendario,             color: "#93bf30", bg: "#f0f7e6", locked: !canUseFeature(profile, "dias_clave") },
    { href: "/stats",    icon: "📊", title: "Estadísticas",             subtitle: "Evolución de tu comunidad.",    color: "#ec4899", bg: "#fdf2f8", locked: !canUseFeature(profile, "stats_basic") },
    { href: "/seguidores", icon: "📈", title: "Tus seguidores",          subtitle: "Cómo crece tu cuenta, día a día.", color: "#f9b23b", bg: "#fff8ef", locked: false },
  ];

  const RED_ICONS: Record<string, string> = { Instagram: "📸", Facebook: "👥", TikTok: "🎵", WhatsApp: "💬" };

  // Popup de novedades v1: solo si el flag es explícitamente false (= migración
  // aplicada y el usuario aún no lo ha visto). undefined (pre-migración) → no se muestra.

  return (
    <div className="max-w-lg mx-auto">
      {/* Header */}
      <div className="px-5 pt-8 pb-4 flex items-center justify-between">
        <Logo size="md" />
        <Link href="/perfil" aria-label="Mi perfil">
          <Avatar profile={avatarProfile} />
        </Link>
      </div>

      {/* Aviso de suscripción activada (tras volver de Stripe Checkout) */}
      {pagoExitoso && (
        <div className="mx-5 mb-4 rounded-2xl p-4 flex items-center gap-3" style={{ backgroundColor: "#f0f7e6", border: "1px solid #d4e8b4" }}>
          <span className="text-xl flex-shrink-0">✅</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold" style={{ color: "#3f6212" }}>Suscripción activa</p>
            <p className="text-xs" style={{ color: "#5a7d2a" }}>¡Gracias! Tu plan puede tardar unos segundos en reflejarse.</p>
          </div>
        </div>
      )}

      {/* Greeting */}
      <div className="px-5 mb-5">
        <h1 className="text-xl font-bold text-gray-900">{nombre ? `Hola, ${nombre} 👋` : "Hola 👋"}</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {recentPosts?.length
            ? `Tienes ${recentPosts.length} publicación${recentPosts.length > 1 ? "es" : ""} reciente${recentPosts.length > 1 ? "s" : ""}.`
            : "¿Listo para crear tu primer post?"}
        </p>
      </div>

      {/* Contador de seguidores — nº + variación del día, al entrar */}
      {topSeg && topSeg.actual !== null && (
        <div className="px-5 mb-5">
          <Link href="/seguidores" className="block bg-white rounded-2xl p-4 shadow-sm transition-all active:scale-[0.98]">
            <div className="flex items-center justify-between mb-1">
              <p className="text-sm font-bold text-gray-800">Tus seguidores · {topSeg.etiqueta}</p>
              <span className="text-lg font-bold" style={{ color: "#f9b23b" }}>→</span>
            </div>
            <div className="flex items-end gap-2">
              <span className="text-3xl font-bold text-gray-900 tabular-nums leading-none">
                {topSeg.actual.toLocaleString("es-ES")}
              </span>
              {topSeg.deltaHoy !== null && topSeg.deltaHoy !== 0 && (
                <span className="text-sm font-bold mb-0.5"
                  style={{ color: topSeg.deltaHoy > 0 ? "#3f6212" : "#b91c1c" }}>
                  {topSeg.deltaHoy > 0 ? "▲ +" : "▼ "}{topSeg.deltaHoy.toLocaleString("es-ES")} hoy
                </span>
              )}
            </div>
          </Link>
        </div>
      )}

      {/* Key date alert */}
      {nextDate && daysUntil !== null && daysUntil <= 14 && (
        <div className="mx-5 mb-5 rounded-2xl p-4 flex items-center gap-3"
          style={{ background: "linear-gradient(135deg, #f9b23b 0%, #f0a020 100%)" }}>
          <span className="text-2xl">📅</span>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm truncate">{nextDate.nombre}</p>
            <p className="text-orange-100 text-xs">
              {daysUntil === 0 ? "¡Hoy!" : daysUntil === 1 ? "Mañana" : `En ${daysUntil} días`}
              {" · "}{new Date(nextDate.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
            </p>
          </div>
          <Link href="/create"
            className="bg-white rounded-xl px-3 py-2 text-xs font-bold flex-shrink-0"
            style={{ color: "#f9b23b" }}>
            Crear
          </Link>
        </div>
      )}

      {/* Generador diario (hoy + mañana) — solo si el plan incluye la feature */}
      {canUseFeature(profile, "pack_semanal") && (
      <div className="px-5 mb-5">
        {generadorActivo ? (
          <Link href="/diaria" className="block bg-white rounded-2xl p-4 shadow-sm transition-all active:scale-[0.98]">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: "#fff3e0" }}>🗓️</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-gray-800">Hoy y mañana</p>
                <p className="text-xs font-semibold" style={{ color: "#f0a020" }}>Tu contenido del día, listo</p>
              </div>
              <span className="text-lg font-bold flex-shrink-0" style={{ color: "#f9b23b" }}>→</span>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              Dos piezas cada día: la de hoy y la de mañana. Publícalas, prográmalas o déjalas pasar — lo que no uses se renueva solo.
            </p>
          </Link>
        ) : (
          <div className="bg-white rounded-2xl p-4 shadow-sm">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: "#fff3e0" }}>🗓️</div>
              <p className="text-sm font-bold text-gray-800">Generador diario</p>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed mb-4">
              Cada día, dos piezas listas (hoy y mañana) con imagen, texto y hashtags. Publícalas o prográmalas; lo que no uses se renueva solo.
            </p>
            <Link href="/perfil#pack-semanal" className="block w-full py-3 rounded-xl font-bold text-white text-sm text-center transition-all active:scale-[0.98]"
              style={{ backgroundColor: "#f9b23b" }}>✨ Activar</Link>
          </div>
        )}
      </div>
      )}

      {/* Conectar cuenta — solo si tiene publicación directa y aún no conectó ninguna */}
      {necesitaConectarCuenta && (
        <div className="px-5 mb-5">
          <div className="bg-white rounded-2xl p-4 shadow-sm" style={{ border: "2px solid #f9d9a8" }}>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: "#fff3e0" }}>🔗</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-gray-800">Conecta tu Instagram y Facebook</p>
                <p className="text-xs font-semibold" style={{ color: "#f0a020" }}>Publica directo, sin copiar y pegar</p>
              </div>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed mb-4">
              Conéctala una vez y podrás publicar y programar tus posts directamente desde o2Wave, eligiendo el destino de cada uno.
            </p>
            <Link href="/perfil#cuentas-sociales" className="block w-full py-3 rounded-xl font-bold text-white text-sm text-center transition-all active:scale-[0.98]"
              style={{ backgroundColor: "#f9b23b" }}>🔗 Conectar cuenta</Link>
          </div>
        </div>
      )}

      {/* Quick actions */}
      <div className="px-5 mb-5">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Acceso rápido</p>
        <div className="space-y-2">
          {QUICK_ACTIONS.map(({ href, icon, title, subtitle, color, bg, locked }) => (
            <Link key={href} href={locked ? "/plans" : href}
              className="bg-white rounded-2xl p-3.5 flex items-center gap-3 shadow-sm transition-all active:scale-[0.98]"
              style={locked ? { opacity: 0.6 } : undefined}>
              <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                style={{ backgroundColor: bg }}>
                {locked ? "🔒" : icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-800">{title}</p>
                <p className="text-xs text-gray-400">{locked ? "Disponible en plan superior" : subtitle}</p>
              </div>
              <span className="text-lg font-bold flex-shrink-0" style={{ color: locked ? "#9ca3af" : color }}>→</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Administración (solo admins) */}
      {profile?.es_admin && (
        <div className="px-5 mb-5">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Administración</p>
          <Link href="/admin"
            className="rounded-2xl p-3.5 flex items-center gap-3 transition-all active:scale-[0.98]"
            style={{ background: "linear-gradient(135deg, #0F0F0F 0%, #1c1c1c 100%)", display: "flex" }}>
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
              style={{ backgroundColor: "rgba(249,178,59,0.15)" }}>
              🛠️
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Administración</p>
              <p className="text-xs text-gray-400">Panel interno de o2Wave</p>
            </div>
            {pendientesAdmin > 0 && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-full flex-shrink-0"
                style={{ backgroundColor: "#f9b23b", color: "#0F0F0F" }}>
                {pendientesAdmin} pendiente{pendientesAdmin === 1 ? "" : "s"}
              </span>
            )}
            <span className="text-lg font-bold flex-shrink-0" style={{ color: "#f9b23b" }}>→</span>
          </Link>
          <Link href="/programados"
            className="mt-2 rounded-2xl p-3.5 flex items-center gap-3 transition-all active:scale-[0.98] bg-white shadow-sm"
            style={{ display: "flex", border: "1px solid #e5e7eb" }}>
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
              style={{ backgroundColor: "#eef5ff" }}>
              🗓️
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-900">Programados</p>
              <p className="text-xs text-gray-500">Posts en cola · cancela antes de que salgan</p>
            </div>
            <span className="text-lg font-bold flex-shrink-0" style={{ color: "#1f5a96" }}>→</span>
          </Link>
          <SesionPersistenteToggle />
        </div>
      )}

      {/* Recent posts */}
      <div className="px-5 mb-5">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Recientes</p>
          <Link href="/create" className="text-xs font-semibold" style={{ color: "#f9b23b" }}>+ Crear</Link>
        </div>
        {recentPosts && recentPosts.length > 0 ? (
          <div className="space-y-2">
            {recentPosts.map(post => (
              <div key={post.id} className="bg-white rounded-2xl p-3.5 flex items-center gap-3 shadow-sm">
                <Link href={`/result?id=${post.id}`}
                  className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer transition-transform active:scale-[0.98]">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                    style={{ backgroundColor: "#f3f4f6" }}>
                    {RED_ICONS[post.red_social] || "📄"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-gray-700 truncate">{post.tema}</p>
                    <p className="text-[10px] text-gray-400 truncate">{limpiarMarkdown(post.texto || "").slice(0, 60)}...</p>
                  </div>
                </Link>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="text-[10px] text-gray-300">
                    {new Date(post.created_at).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
                  </span>
                  <form action={deletePost}>
                    <input type="hidden" name="id" value={post.id} />
                    <button type="submit" aria-label="Borrar post"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors">
                      🗑️
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl p-6 text-center shadow-sm">
            <span className="text-4xl block mb-2">✨</span>
            <p className="text-sm font-semibold text-gray-600 mb-1">Aún no hay posts</p>
            <p className="text-xs text-gray-400 mb-3">Crea tu primer contenido con IA</p>
            <Link href="/create"
              className="inline-block px-5 py-2.5 rounded-xl font-bold text-white text-xs"
              style={{ backgroundColor: "#f9b23b" }}>
              Crear ahora
            </Link>
          </div>
        )}
      </div>

      {/* Plan banner: solo donde tiene sentido mejorar (free ONG o Early Bird). No a admins. */}
      {!profile?.es_admin && ["ong_pequena", "earlybird"].includes(profile?.plan_actual ?? "") && (
        <div className="mx-5 mb-5 rounded-2xl p-4 flex items-center gap-3"
          style={{ background: "linear-gradient(135deg, #0F0F0F 0%, #1c1c1c 100%)" }}>
          <span className="text-2xl">🚀</span>
          <div className="flex-1">
            <p className="text-white font-bold text-sm">Mejora tu plan</p>
            <p className="text-gray-400 text-xs">Desbloquea más posts y funciones</p>
          </div>
          <Link href="/plans"
            className="px-3 py-2 rounded-xl text-xs font-bold flex-shrink-0"
            style={{ backgroundColor: "#f9b23b", color: "#0F0F0F" }}>
            Ver planes
          </Link>
        </div>
      )}
    </div>
  );
}
