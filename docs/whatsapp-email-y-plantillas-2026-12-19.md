# WhatsApp — email a usuarios + textos de plantillas (borrador 19/12/2026)

Para revisar. **Nada de esto se ha enviado ni publicado.** Son borradores.

---

## 1. Email a los usuarios de o2Wave

**Objetivo:** que completen su ficha (teléfono + Instagram/redes) y marquen la
casilla de consentimiento de WhatsApp, para (a) que o2Wave aprenda su estilo desde
su Instagram y (b) poder avisarles por WhatsApp de su pack semanal y novedades.

**De:** o2Wave (@o2wave.app, vía Brevo)
**Para:** usuarios registrados
**Asunto (opciones):**
- A) `Completa tu ficha en 2 minutos y no te pierdas nada`
- B) `Un par de datos y o2Wave escribirá aún más como tú`
- C) `Añade tu WhatsApp para recibir tus avisos`

### Cuerpo (borrador)

> Hola 👋
>
> Gracias por estar en o2Wave. Para sacarle todo el partido, nos faltan un par de
> datos en tu ficha — se tarda menos de dos minutos:
>
> **1. Tu Instagram.** o2Wave lo usa para aprender tu estilo y escribir aún más
> parecido a ti.
>
> **2. Tu teléfono y el permiso de WhatsApp.** Si lo activas, te avisamos por
> WhatsApp de tu pack semanal y de las novedades, sin que tengas que estar
> pendiente de la app. Solo avisos útiles, nada de spam, y te das de baja cuando
> quieras escribiendo **BAJA**.
>
> 👉 **[Completar mi ficha](https://www.o2wave.app/perfil)**
>
> Cualquier cosa, respóndenos a este correo.
>
> Un abrazo,
> El equipo de o2Wave · Generación o2

**Notas:**
- El botón lleva a `/perfil`, donde ya está la casilla nueva de consentimiento.
- Tono español estándar, sin "-e".
- Si quieres, segmentamos: enviar solo a quien NO tiene teléfono/consentimiento
  (para no molestar a quien ya lo completó).

---

## 2. Plantillas de WhatsApp — añadir la línea de baja

**Regla de Sebas:** cada mensaje enviado por WhatsApp debe terminar indicando que
se puede dar de baja escribiendo **BAJA**.

Las respuestas automáticas (texto libre) ya lo llevan. Faltan las **4 plantillas
aprobadas** (los avisos que mandamos nosotros). Hay que añadir a cada una, al
final, una línea de pie:

> _Para dejar de recibir estos avisos, escribe BAJA._

**Plantillas a editar** (en WhatsApp Manager → Plantillas):
1. `go2_optin_confirmacion`
2. `go2_evento_aviso`
3. `go2_novedad_blog`
4. `go2_acompanamiento_recordatorio`

**Importante:** editar una plantilla aprobada obliga a **reenviarla a aprobación
de Meta** (suele tardar de minutos a 1-2 días). Mientras no estén re-aprobadas,
siguen válidas las versiones actuales.

**Cómo lo haremos (contigo, ~5 min):** abro WhatsApp Manager, en cada plantilla
copio el texto actual, le añado la línea de pie al final (en el componente de
cuerpo o como footer, según permita cada una) y la reenvío. Necesito tu login de
Meta delante; yo conduzco.

---

## Estado

- [x] Casilla de consentimiento en la ficha → **desplegada en TEST** (falta tu
      login para la captura visual) + migración SQL preparada.
- [ ] Email → este borrador, pendiente de tu OK para enviar (no lo mando sin ti).
- [ ] Plantillas → pendiente de hacerlo juntos con tu login de Meta.
