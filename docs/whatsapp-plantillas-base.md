# Plantillas base de WhatsApp para aprobar en Meta (Fase A — Go2)

> Se crean en **WhatsApp Manager → Plantillas de mensajes → Crear plantilla**.
> Idioma: **Español (es)**. Las `{{1}}`, `{{2}}`… son variables que rellena el
> servidor al enviar. La **categoría** importa: *utility* se aprueba fácil y es
> barata; *marketing* se paga por mensaje y es más estricta con el opt-in.
> Reglas de copy Go2: español estándar, sin "-e"; la @ (tod@s) está permitida.

---

## 1. Confirmación de alta (opt-in) — categoría: UTILITY
Nombre sugerido: `go2_optin_confirmacion`

```
¡Hola {{1}}! Te has suscrito a los avisos de Generación o2 por WhatsApp. 🧡
Te escribiremos solo con lo importante: eventos, novedades y formas de colaborar.
Para dejar de recibirlos, responde BAJA en cualquier momento.
```
Variables: {{1}} = nombre.

---

## 2. Aviso de evento de la agenda — categoría: MARKETING
Nombre sugerido: `go2_evento_aviso`

```
Hola {{1}}, tenemos un evento que te puede interesar:
📅 {{2}}
📍 {{3}}
Toda la info y entradas aquí: {{4}}
Si ya no quieres estos avisos, responde BAJA.
```
Variables: {{1}}=nombre, {{2}}=nombre del evento + fecha, {{3}}=lugar, {{4}}=enlace.
(Botón opcional: "Ver evento" tipo URL apuntando al enlace.)

---

## 3. Nueva publicación / novedad — categoría: MARKETING
Nombre sugerido: `go2_novedad_blog`

```
Hola {{1}}, nueva publicación en Generación o2:
«{{2}}»
Léela aquí 👉 {{3}}
Responde BAJA para dejar de recibir novedades.
```
Variables: {{1}}=nombre, {{2}}=titular, {{3}}=enlace.

---

## 4. Recordatorio de acompañamiento — categoría: UTILITY
Nombre sugerido: `go2_acompanamiento_recordatorio`
(Solo para acompañamientos ya acordados a pruebas médicas que exigen acompañante.)

```
Hola {{1}}, te recordamos tu acompañamiento con Generación o2:
🗓️ {{2}} a las {{3}}
📍 {{4}}
Si necesitas cambiar algo, responde a este mensaje.
```
Variables: {{1}}=nombre, {{2}}=fecha, {{3}}=hora, {{4}}=lugar.

---

## Notas de aprobación
- **BAJA / opt-out**: incluir una vía de baja es buena práctica y refuerza la
  aprobación. El servidor debe honrar el "BAJA" (marcar opt-out en el perfil).
- Meta rechaza plantillas con lenguaje demasiado promocional en *utility*; si una
  de las de arriba se rechaza como utility, se reenvía como *marketing*.
- No meter URLs acortadas raras ni todo en mayúsculas (se penaliza).
- Tras aprobación, el `name` exacto es el que usa `enviarPlantilla()` en el código.

---

## Estado de envío (17/12/2026) — las 4 ENVIADAS A REVISIÓN

WABA `1052921233735441` (número +34 697969271). Las 4 están en estado
**"En revisión"** en WhatsApp Manager. Idioma elegido: **Spanish** (código `es`,
coincide con `WABA_LANG="es"`).

Cambios respecto a la base al enviarlas (motivo: el editor de Meta descoloca al
final cualquier emoji o carácter especial —«, 📅, 📍, 🗓️, 👉— que vaya justo antes
de una variable; además hay que insertar las variables con el botón "Añadir
variable", nunca tecleando `{{` porque autocompleta y las duplica). Por eso se
quitaron emojis y comillas y se usaron etiquetas de texto. **El texto final
enviado es el de abajo** (es lo que se mandará al usuario, no el de la base):

**1. `go2_optin_confirmacion` — se envió como MARKETING** (Meta avisó de que con
"eventos/novedades/colaborar" no encaja en Servicio y lo rechazaría; se aceptó su
recomendación de Marketing). Texto igual que la base (con 🧡). Muestra {{1}}=María.

**2. `go2_evento_aviso` — MARKETING.** Texto final (sin emojis, sin botón):
```
Hola {{1}}, tenemos un evento que te puede interesar:
Fecha: {{2}}
Lugar: {{3}}
Toda la info y entradas aquí: {{4}}
Si ya no quieres estos avisos, responde BAJA.
```

**3. `go2_novedad_blog` — MARKETING.** Texto final (sin «» ni 👉):
```
Hola {{1}}, hay nueva publicación en el blog de Generación o2: {{2}}
Léela aquí: {{3}}
Responde BAJA para dejar de recibir novedades.
```

**4. `go2_acompanamiento_recordatorio` — SERVICIO (utility).** Texto final (sin emojis):
```
Hola {{1}}, te recordamos tu acompañamiento con Generación o2.
Fecha: {{2}}
Hora: {{3}}
Lugar: {{4}}
Si necesitas cambiar algo, responde a este mensaje.
```

Los `name` NO cambiaron, así que `enviarPlantilla()` sigue valiendo. Si alguna se
rechaza, reenviar como Marketing (o ajustar copy) y volver a revisión.

### Pendiente (necesita a Sebas)
- **Token** permanente del System User → vars `WABA_TOKEN` / `WABA_PHONE_NUMBER_ID`
  / `WABA_ID` / `WABA_ENABLED` en Render (y Vercel si sigue vivo).
- **Método de pago** en la WABA para poder enviar.
- **"Configuraciones de pagos: India"** aparece en el menú de WhatsApp Manager
  (raro para una WABA de España) — revisar al poner el método de pago.
- Cablear el módulo `src/lib/whatsapp/` a la app + captura de opt-in.
- **App Review** de `whatsapp_business_messaging` + `_management`.
