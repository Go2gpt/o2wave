# Montar WhatsApp en o2Wave con una WABA (WhatsApp Business Account)

> Estado: GUÍA / planificación. NO construido. Fecha: 17/12/2026.
> Decisión que lo gatilla todo: **Opción A (una WABA de Go2)** vs **Opción B (multi-cuenta, cada ONG la suya)**. Ver sección final.

## Qué es una WABA y por qué no es "conectar y ya"

Una **WABA** es la cuenta de WhatsApp Business que cuelga de un negocio de Meta. Para enviar mensajes por programa se usa la **WhatsApp Cloud API** (alojada por Meta, no hace falta montar servidor para el número). La clave que condiciona TODO el producto:

- **Ventana de 24h + plantillas**: solo puedes escribir libremente a un usuario durante las 24h siguientes a que ÉL te escriba. Fuera de esa ventana (p. ej. un aviso que inicias tú), el mensaje **tiene que ser una plantilla pre-aprobada por Meta** (categorías: *marketing*, *utility*, *authentication*).
- **Opt-in obligatorio**: la política de WhatsApp **exige consentimiento explícito** de cada destinatario antes de escribirle. Hay que capturarlo y registrarlo (checkbox en el alta: "quiero recibir avisos por WhatsApp"). Esto no es opcional, Meta lo controla y suspende cuentas que no lo cumplen.
- **Número dedicado**: el número que registres en la WABA **no puede estar activo en la app normal de WhatsApp / WhatsApp Business**. O es un número nuevo, o uno que se libere de WhatsApp antes.

## Lo que YA tenemos a favor

- Negocio de Meta verificado: **o2Wave** (`1660364045225029`) ✅ y negocio **Generación o2** (`2106213496335534`).
- App de Meta ya creada: **"o2Wave Publisher - Interno"** (App ID `1371776674871537`) — se le añade el producto WhatsApp encima.
- La app o2Wave ya pide **teléfono** en la ficha del usuario.

## Pasos de montaje (vía Cloud API — ruta recomendada)

1. **Añadir el producto WhatsApp** a la app de Meta (dashboard de la app → *Add Product → WhatsApp → Set up*). Esto crea/enlaza una WABA bajo el portfolio del negocio.
2. Meta da de entrada un **número de pruebas gratis** + hasta **5 destinatarios de test** → se puede probar el envío SIN aprobación todavía. Ideal para la prueba con Pol.
3. **Añadir el número real** (WhatsApp Manager → add number → verificación por SMS/llamada).
4. **Nombre para mostrar** (display name) + perfil de empresa → Meta lo revisa.
5. **Crear plantillas** de mensaje en WhatsApp Manager y mandarlas a aprobación (minutos a 24h). Ej.: aviso de evento, recordatorio, novedad. Hay que pensar qué plantillas queremos.
6. **Token permanente**: crear un *System User* en Business Settings y generar su token. Con eso + **Phone Number ID** + **WABA ID**, el servidor llama a la Cloud API:
   `POST https://graph.facebook.com/v.../{PHONE_NUMBER_ID}/messages`
7. **Para producción real** (más allá de los 5 de test y con volumen):
   - Verificación de negocio ✅ (ya la tenemos).
   - **App Review** de los permisos `whatsapp_business_messaging` + `whatsapp_business_management` (Advanced Access). **Mismo muro de App Review que los anuncios** — otro proceso de revisión de Meta.
   - Número registrado + display name aprobado.
8. **Consentimiento (opt-in)** capturado y guardado por usuario. Necesario en A y en B.

## Coste

WhatsApp cobra **por mensaje de plantilla**, y varía por país y categoría (utility/marketing/authentication). Meta cambió el modelo de precios en 2025 y lo sigue tocando → **consultar la tarifa vigente de Meta** antes de prometer cifras. Regla general: *utility* dentro de la ventana de servicio suele ser barato o gratis; *marketing* se paga por mensaje.

## Las dos formas de montarlo para o2Wave

### Opción A — Una WABA central de Go2 (MVP recomendado)
- Go2/o2Wave envía desde **un número y una WABA propia**, con plantillas de Go2, a su propia comunidad/usuarios.
- **Simple.** Un token, una cuenta, pocas piezas. Se monta y se prueba rápido (empezando por el número de test + Pol).
- Limitación: solo sirve para que **Go2** mande. No permite que cada ONG usuaria escriba a SU gente.

### Opción B — Multi-cuenta: cada ONG su WhatsApp (producto estrella real)
- Cada ONG usuaria conecta **su propio** WhatsApp Business dentro de o2Wave.
- Requiere que o2Wave sea **Tech Provider / Solution Partner** con **Embedded Signup**: la ONG hace onboarding de su número bajo su propia WABA, y o2Wave gestiona **un token por cliente**.
- Mucho más potente, pero **mucho más complejo**: flujo Embedded Signup, gestión multi-token, y App Review más exigente.

### Recomendación
Igual que con autopost y con anuncios: **empezar por A** (first-party, prueba con el número de test y con Pol), validar plantillas + opt-in + envío, y dejar **B (Embedded Signup multi-cuenta)** para cuando A funcione. No montar B de entrada.

## Camino crítico (qué bloquea qué)

Lo que **no puedo hacer yo** y depende de Sebas / Meta:
1. **Decidir A o B** (gatilla el diseño).
2. **Designar/dar de alta un número** dedicado (no puede estar en WhatsApp normal).
3. **Login de Meta** para añadir el producto WhatsApp y generar el token (se puede desde el móvil, en el navegador, en developers.facebook.com / Business Suite).
4. **App Review** de los permisos de WhatsApp para producción (tras la prueba con número de test).

Lo que **sí puedo preparar yo** sin bloqueos (cuando se decida A/B):
- Módulo de envío server-side (Cloud API) con el token.
- Captura y registro del **opt-in** en el alta/perfil.
- Plantillas base redactadas para mandar a aprobación.
