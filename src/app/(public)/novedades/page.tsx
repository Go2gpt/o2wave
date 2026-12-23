import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Novedades — o2Wave",
  description:
    "Qué hay de nuevo en o2Wave: publica y programa en tus redes, impulsa con € tus publicaciones, mide tu crecimiento y mucho más.",
  openGraph: {
    title: "Novedades o2Wave",
    description:
      "o2Wave da un salto: crea, publica, programa e impulsa tu contenido desde un solo sitio.",
    url: "https://www.o2wave.app/novedades",
    type: "website",
  },
};

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Inter:wght@400;500;600&display=swap');
.nov-root{
  --bg:#fbf6ec; --surface:#ffffff; --fg:#20190e; --muted:#6f6350;
  --line:#ece2d0; --accent:#f5a61c; --accent-ink:#8a5a00; --green:#7fae25;
  --soon-bg:#fff2d9; --soon-fg:#9a6a00; --live-bg:#eaf4d8; --live-fg:#4d6b14;
  --display:"Poppins",system-ui,sans-serif; --body:"Inter",system-ui,sans-serif;
  background:var(--bg); color:var(--fg); font-family:var(--body);
  line-height:1.55; -webkit-font-smoothing:antialiased; min-height:100vh;
}
@media (prefers-color-scheme:dark){.nov-root{
  --bg:#14110b; --surface:#1f1a12; --fg:#f4ede0;
  --muted:#ada08a; --line:#332a1d; --accent:#f7b43f; --accent-ink:#f7b43f; --green:#a7cf52;
  --soon-bg:#3a2d12; --soon-fg:#f3c874; --live-bg:#26331a; --live-fg:#b6d87f;
}}
.nov-root *{box-sizing:border-box}
.nov-root .wrap{max-width:860px;margin:0 auto;padding-left:max(18px,env(safe-area-inset-left,0px));padding-right:max(18px,env(safe-area-inset-right,0px))}
.nov-root h1,.nov-root h2,.nov-root h3{font-family:var(--display);text-wrap:balance;margin:0;letter-spacing:-.01em}
.nov-root p{margin:0}
.nov-root .eyebrow{font-family:var(--display);font-weight:700;font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--accent-ink)}
.nov-root header.top{padding-block:22px 6px}
.nov-root .brand{display:flex;align-items:center;gap:10px;font-family:var(--display);font-weight:800;font-size:1.35rem}
.nov-root .brand .o2{color:var(--green)}
.nov-root .brand .o2 sup{font-size:.6em;top:-.5em}
.nov-root .brand .wave{color:var(--accent)}
.nov-root .brand .tag{margin-left:auto;font-family:var(--body);font-weight:600;font-size:.74rem;color:var(--muted)}
.nov-root .hero{padding-block:26px 30px;border-bottom:1px solid var(--line)}
.nov-root .hero h1{font-weight:800;font-size:clamp(1.9rem,6vw,3rem);line-height:1.16}
.nov-root .hero h1 .hl{color:var(--accent)}
.nov-root .hero p.sub{margin-top:14px;font-size:clamp(1rem,2.6vw,1.18rem);color:var(--muted);max-width:40ch}
.nov-root section{padding-block:30px}
.nov-root section + section{border-top:1px solid var(--line)}
.nov-root .sec-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:18px}
.nov-root .sec-head h2{font-weight:700;font-size:clamp(1.3rem,3.6vw,1.7rem)}
.nov-root .pill{display:inline-flex;align-items:center;gap:6px;font-family:var(--display);font-weight:700;font-size:.66rem;letter-spacing:.06em;text-transform:uppercase;padding:4px 10px;border-radius:999px;white-space:nowrap}
.nov-root .pill.soon{background:var(--soon-bg);color:var(--soon-fg)}
.nov-root .pill.new{background:var(--accent);color:#2a1c00}
.nov-root .pill.live{background:var(--live-bg);color:var(--live-fg)}
.nov-root .leap{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.nov-root .big{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:10px;min-width:0}
.nov-root .big .ico{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;font-size:1.35rem;background:linear-gradient(140deg,#fff3dc,#ffe7bd)}
@media (prefers-color-scheme:dark){.nov-root .big .ico{background:linear-gradient(140deg,#2c2210,#3a2c13)}}
.nov-root .big h3{font-weight:700;font-size:1.08rem}
.nov-root .big p{color:var(--muted);font-size:.95rem}
.nov-root .how{margin-top:2px;font-size:.86rem;color:var(--fg);background:var(--bg);border:1px dashed var(--line);border-radius:10px;padding:8px 10px}
.nov-root .how b{color:var(--accent-ink);font-weight:600}
.nov-root .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.nov-root .item{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px;min-width:0}
.nov-root .item .t{display:flex;align-items:center;gap:9px;font-family:var(--display);font-weight:700;font-size:1rem}
.nov-root .item .t .e{font-size:1.15rem}
.nov-root .item p{margin-top:6px;color:var(--muted);font-size:.9rem}
.nov-root .steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;counter-reset:s}
.nov-root .step{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px 16px 16px;min-width:0}
.nov-root .step::before{counter-increment:s;content:counter(s);font-family:var(--display);font-weight:800;font-size:.9rem;color:#fff;background:var(--accent);width:26px;height:26px;border-radius:999px;display:grid;place-items:center;position:absolute;top:-13px;left:16px}
.nov-root .step h3{font-weight:700;font-size:1rem;margin-bottom:4px}
.nov-root .step p{color:var(--muted);font-size:.9rem}
.nov-root footer{padding-block:28px 36px;border-top:1px solid var(--line)}
.nov-root .plans{display:flex;gap:10px;flex-wrap:wrap;margin:4px 0 18px}
.nov-root .plan{border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--surface);min-width:0}
.nov-root .plan .n{font-family:var(--display);font-weight:700;font-size:.92rem}
.nov-root .plan .pr{color:var(--accent-ink);font-weight:600;font-size:.86rem}
.nov-root .plan .pr sup{color:var(--accent);font-weight:700}
.nov-root .note{font-size:.8rem;color:var(--muted);margin:0 0 18px;max-width:62ch;line-height:1.5}
.nov-root .cta{display:inline-block;background:var(--accent);color:#2a1c00;font-family:var(--display);font-weight:700;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:1rem}
.nov-root .sign{margin-top:18px;color:var(--muted);font-size:.84rem;line-height:1.5}
.nov-root .url{font-weight:600;color:var(--accent-ink);word-break:break-all}
`;

const BODY = `
<div class="wrap">
  <header class="top">
    <div class="brand">
      <span class="o2">o<sup>2</sup></span><span class="wave">Wave</span>
      <span class="tag">by Generación o2</span>
    </div>
  </header>

  <div class="hero">
    <p class="eyebrow">Novedades</p>
    <h1>Tu contenido, creado <span class="hl">y publicado</span> sin perder tiempo.</h1>
    <p class="sub">o2Wave da un salto: además de crear tus posts con IA, ahora conecta tus redes, publica por ti y te deja dejarlo todo programado.</p>
  </div>

  <section>
    <div class="sec-head"><h2>El gran salto</h2></div>
    <div class="leap">
      <div class="big">
        <div class="ico">🚀</div>
        <h3>Publica directo en tus redes</h3>
        <p>Conecta tu Instagram (y su Facebook) una sola vez y publica desde o2Wave, sin descargar ni copiar-pegar.</p>
        <div class="how">Cómo: <b>Perfil → Conectar una cuenta</b>. Eliges la Página y listo.</div>
      </div>
      <div class="big">
        <div class="ico">🗓️</div>
        <h3>Programa tus publicaciones</h3>
        <p>¿Mañana no puedes? Déjalo hecho. Eliges el día y el post sale solo a las 08:00. Cancélalo cuando quieras.</p>
        <div class="how">Cómo: al crear un post, <b>“Programar un día”</b> → elige la fecha.</div>
      </div>
      <div class="big">
        <div class="ico">🎯</div>
        <h3>Elige dónde publicar</h3>
        <p>Si tienes varias cuentas, decides el destino de cada post. O publica en <b>las dos a la vez</b>.</p>
        <div class="how">Cómo: en el desplegable de cuenta, elige una o <b>“Las dos cuentas”</b>.</div>
      </div>
      <div class="big">
        <div class="ico">📣</div>
        <h3>Impulsa con € tus publicaciones</h3>
        <p>Convierte un post en anuncio y llega a mucha más gente. La IA escribe el titular y los textos; tú pones el presupuesto. Puedes subir tu propia foto.</p>
        <div class="how">Cómo: <b>Inicio → “Crear contenido impulsado con €”</b>.</div>
      </div>
    </div>
  </section>

  <section>
    <div class="sec-head"><h2>Novedades</h2></div>
    <div class="grid">
      <div class="item">
        <div class="t"><span class="e">🎨</span> Colores de marca</div>
        <p>Pon tus banners en el color que toque. Incluye un rojo para el Día Mundial contra el Sida.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">🏷️</span> Banner de marca</div>
        <p>Tu titular con tus colores y tu logo, sin generar foto. Rápido y reconocible.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">📦</span> Pack semanal automático</div>
        <p>7 días de contenido listos cada semana, con su PDF para revisar de un vistazo.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">📅</span> Días clave</div>
        <p>Calendario de efemérides y tus propias fechas: un post a medida con un clic.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">🌍</span> Idiomas y formatos</div>
        <p>Escribe en español, catalán o inglés, elige el tono y crea post o story.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">📈</span> Estadísticas</div>
        <p>Sigue la evolución de tu comunidad desde la propia app.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">📊</span> Contador de seguidores</div>
        <p>Mira crecer tu cuenta cada día, con tu gráfico de crecimiento desde el primer día.</p>
      </div>
      <div class="item">
        <div class="t"><span class="e">🖼️</span> Tu foto en los anuncios</div>
        <p>Sube tu propia imagen y la IA escribe los textos acordes a lo que se ve en ella.</p>
      </div>
    </div>
  </section>

  <section>
    <div class="sec-head"><h2>Cómo empezar</h2></div>
    <div class="steps">
      <div class="step">
        <h3>Entra en o2Wave</h3>
        <p>Abre la app y completa tu perfil de marca (misión, causas, colores).</p>
      </div>
      <div class="step">
        <h3>Crea tu post</h3>
        <p>En “Crear contenido”, escribe el tema y deja que la IA haga el texto y la imagen.</p>
      </div>
      <div class="step">
        <h3>Publícalo o prográmalo</h3>
        <p>Compártelo, publícalo en tu cuenta o déjalo listo para el día que elijas.</p>
      </div>
    </div>
  </section>

  <footer>
    <p class="eyebrow">Planes</p>
    <div class="plans">
      <div class="plan"><div class="n">Free</div><div class="pr">0€<sup>*</sup></div></div>
      <div class="plan"><div class="n">Pro</div><div class="pr">4,95€/mes</div></div>
      <div class="plan"><div class="n">Pro Nonprofit</div><div class="pr">1,95€/mes · ONG</div></div>
    </div>
    <p class="note">* El plan Free es gratuito para empezar a crear contenido. o2Wave nace dentro de una ONG (Asociación Generación o2): por eso las entidades sin ánimo de lucro tienen condiciones especiales, como el plan Pro Nonprofit a 1,95€/mes.</p>
    <a class="cta" href="https://o2wave.app">Abrir o2Wave →</a>
    <p class="sign">
      o2wave.app &nbsp;·&nbsp; <span class="url">https://o2wave.app</span><br>
      Un proyecto de la Asociación Generación o2. Gracias por comunicar mejor.
    </p>
  </footer>
</div>
`;

export default function NovedadesPage() {
  return (
    <main className="nov-root">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div dangerouslySetInnerHTML={{ __html: BODY }} />
    </main>
  );
}
