# Integraciones nativas: qué hay, qué falta y qué queda en Composio

Doc vivo del trabajo de reemplazo de Composio. Estado al 27/12/2026, sobre main `6286d1f`.
Se actualiza en cada tanda: si una app cambia de columna, se cambia acá.

## Cómo se lee

Tres columnas:

- **Nativo**: ya está en el repo, se conecta desde /connections y corre en los flujos.
- **Pendiente**: hay que construirlo. Cada una trae su tipo de autenticación y, si necesita algo de Leo, los pasos numerados.
- **Queda en Composio**: no conviene traerlo (auditoría o revisión del proveedor).

Tipos de autenticación:

- **Clave o token**: el usuario genera una clave en su cuenta y la pega. No hace falta registrar nada en el proveedor, así que no depende de Leo.
- **OAuth propio**: hace falta registrar la app en el proveedor (consola, pantalla de consentimiento, a veces revisión). Depende de Leo.
- **Verificación del proveedor**: el proveedor revisa la app antes de dejar usarla con cuentas de terceros. Se queda en Composio.

## 1. Lo que hoy pasa por Composio

Inventario sobre la copia de staging: 252 flujos, 19 acciones distintas.

| Acción de Composio | Flujos | Estado hoy |
| --- | --- | --- |
| `GOOGLEDOCS_GET_DOCUMENT_PLAINTEXT` | 21 | Nativo: `Leer documento` (Google Docs) |
| Sheets (10 acciones) | 43 | Ya era nativo: sólo migración |
| Gmail (3 acciones) | 22 | Queda en Composio |
| Notion (2 acciones) | 2 | Nativo: `Crear pagina`, `Consultar base` |
| `SLACK_CHAT_POST_MESSAGE` | 1 | Ya era nativo (`Enviar mensaje`): sólo migración |
| `WORDPRESS_CREATE_POST` | 1 | Nativo: `Crear post` |

Aviso sobre el dato: en esa copia los 252 flujos figuran inactivos, así que sirve para saber qué acciones se usan, no qué está corriendo. En la base aparece `google_sheets` con guion bajo como si fuera otro toolkit: es la misma app que Sheets, ya nativa.

## 2. Tabla de estado

### Nativo, agregado en este trabajo

| App | Autenticación | Acciones |
| --- | --- | --- |
| Google Docs | OAuth propio (scope `documents`, dentro de la conexión de Google) | Leer documento, Crear documento, Agregar texto al final, Reemplazar texto |
| Notion | Token de integración interna | Crear pagina, Agregar contenido, Consultar base, Leer pagina |
| WordPress | Usuario + contraseña de aplicación | Crear post, Editar post, Listar posts |
| WooCommerce | Consumer key + secret | Listar pedidos, Leer pedido, Cambiar estado de pedido, Actualizar stock, Listar productos |
| Shopify | Admin API access token (app personalizada) | Listar pedidos, Leer pedido, Listar productos, Cambiar estado de producto |
| Brevo | API key v3 | Enviar mail, Guardar contacto |
| Airtable | Personal access token | Listar registros, Crear registro, Actualizar registro |
| Twilio | Account SID + Auth Token | Enviar SMS o WhatsApp, Listar mensajes |
| Trello | API key + token | Crear tarjeta, Mover tarjeta, Listar tarjetas |
| DeepL | Auth key | Traducir texto, Ver consumo |
| Mailchimp | API key con datacenter | Sumar contacto, Listar contactos |
| Klaviyo | Private API key + revision | Guardar perfil, Registrar evento |
| SendGrid | API key | Enviar mail, Listar plantillas |
| Jotform | API key | Listar envios, Listar formularios |
| ClickUp | Token personal | Crear tarea, Listar tareas |
| ElevenLabs | API key | Texto a audio, Listar voces |
| HubSpot | Private app token | Crear contacto, Buscar contactos |
| Google Maps | API key | Validar direccion, Distancia y tiempo |
| Supabase | URL + service role key | Leer filas, Insertar fila, Actualizar filas |
| Envia.com | Token + entorno | Cotizar envio, Generar guia, Rastrear envio, Cancelar guia |
| Falabella Seller Center (ampliada) | User ID + API key firmada | Get Products, Actualizar stock, Listar ordenes, Leer items de una orden |
| Holded | API key (Bearer, API v2) | Crear factura, Listar facturas. Necesita cuenta de Holded con el scope de escritura de ventas |
| PayPal | Client id + secret (client credentials, sandbox o live) | Crear orden, Capturar orden, Leer orden, Reembolsar. Tiene sandbox de verdad |
| Etsy | Keystring + shared secret | Listar listings activos, Leer listing. Solo endpoints publicos: pedidos y stock necesitan OAuth 2.0 con token de una hora y todavia no hay lane de OAuth para Etsy |
| Amazon | Refresh token LWA + claves AWS (SP-API) | Listar pedidos, Leer pedido, Leer items de un pedido, Ver stock FBA. Necesita cuenta de vendedor con app autorizada en Seller Central; no hay sandbox |
| Siigo | Usuario + access key (Colombia) | Crear factura, Consultar factura, Listar clientes, Listar productos. Necesita cuenta Siigo con NIT; no hay sandbox, las credenciales de prueba se piden a soporte |

### Nativo, ya estaba

Alegra, ARCA, Bsale, Chatwoot, Chilexpress, Clerk, Conekta, Correo Argentino, Culqi, dLocal, Envíopack, Estafeta, Facturama, Falabella, GitHub, Google (Sheets, Calendar, Drive), Jumpseller, Linear, Mercado Libre, Mercado Pago, Microsoft 365 (Outlook, Calendar, OneDrive, Excel), Nubefact, PayU, PlacetoPay, PrestaShop, Redsys, Resend, Servientrega, SEUR, Slack, Stripe, Telegram, Tiendanube, Transbank, VTEX, Webflow, WhatsApp Business, Wompi, Xubio, Zipnova. Más las de plataforma: AI Gateway, Blob, fal.ai, Firecrawl, Perplexity, Superagent, v0.

### Pendiente, clave o token (no depende de Leo)

| App | Por qué | Autenticación |
| --- | --- | --- |
| MailerLite | Alternativa barata para listas chicas | API key |
| ActiveCampaign | Automatizaciones de mail con CRM | API key + URL de la cuenta |
| Pipedrive | CRM | API token |

### Pendiente para completar Etsy

Etsy quedo en modo lectura de listings. Falta:
- Lane de OAuth 2.0 con refresh rotativo (el access token de Etsy dura una hora y hay que refrescarlo).
- Tienda de Etsy propia.
- App aprobada por Etsy: sin revision no hay acceso a produccion.

Con esas tres cosas se suman pedidos (receipts) y stock por listing.

### Pendiente, OAuth propio (depende de Leo)

Asana, Monday, Zendesk, Gorgias, Typeform, Calendly, Dropbox, Box, QuickBooks, Xero, Zoho Books, Intercom, DocuSign, Canva, Figma, Salesforce.

Cada una necesita registrar la app en el proveedor y, en varios casos, una pantalla de consentimiento propia. Se hacen cuando Leo tenga la semana para los registros.

### Queda en Composio

| App | Motivo |
| --- | --- |
| Gmail | Decisión ya tomada: sigue en Composio. Además Google pide auditoría de seguridad para el scope de lectura de mail con cuentas de terceros. |
| Google Drive completo | El scope `drive` es restringido y pide auditoría. Lo que hacemos hoy usa `drive.file`, que no lo es. |
| Meta (Facebook, Instagram), TikTok | Revisión de app y verificación de negocio del proveedor. |
| Google Ads | Revisión de Google Ads y cuenta de desarrollador. |
| Herramientas MCP (678 toolkits `DCR_OAUTH`) | No son apps de negocio: son servidores MCP. No aplican al catálogo. |

## 3. Pasos de Leo, en el orden que va a ver en pantalla

### Google Docs

1. Entrar a `console.cloud.google.com` con la cuenta del proyecto "Active-clone".
2. APIs y servicios, Biblioteca, buscar **Google Docs API**, Habilitar.
3. APIs y servicios, Pantalla de consentimiento de OAuth, Editar, Permisos, agregar `https://www.googleapis.com/auth/documents` (la pantalla lo muestra como "Ver, editar, crear y borrar todos tus documentos de Google Docs"), Guardar.
4. En la app: Conexiones, Google, **Reconectar**.

El paso 4 no es opcional: el refresh token que ya existe no trae el scope nuevo. Sin reconectar, las acciones de Docs responden "La conexion de Google no tiene permiso de Docs". El scope es sensible, no restringido: no pide auditoría de Google. Si la pantalla de consentimiento está en modo prueba, el mail con el que se prueba tiene que estar en usuarios de prueba.

### WooCommerce

1. En WordPress: WooCommerce, Ajustes, Avanzado, API REST, **Agregar clave**.
2. Descripción: `active-clone`. Usuario: el usuario administrador. Permisos: **Lectura/Escritura**.
3. **Generar clave de API**.
4. Copiar la **consumer key** (`ck_...`) y la **consumer secret** (`cs_...`). El secret se muestra una sola vez.
5. En la app: Conexiones, WooCommerce, pegar la URL de la tienda, la key y el secret, **Probar**.

### Shopify

1. Admin de Shopify, Configuración, Apps y canales de venta, **Desarrollar apps**, Crear app.
2. Nombre: `active-clone`.
3. Configuración, **Admin API**, marcar `read_orders`, `read_products` y `write_products`.
4. Guardar, **Instalar app**, Instalar.
5. Copiar el **Admin API access token** (`shpat_...`).
6. En la app: Conexiones, Shopify, dominio `.myshopify.com`, token y versión de la API (la que muestra el admin; el campo viene con una por defecto y se cambia si Shopify dice que no existe).

### Notion

1. `notion.so/my-integrations`, **New integration**, nombre `active-clone`, elegir el workspace.
2. Copiar el **Internal Integration Secret** (`ntn_...`).
3. Abrir la página o base que va a usar, menú `...`, **Connections**, agregar la integración. Sin este paso la integración no ve nada.
4. En la app: Conexiones, Notion, pegar el token, **Probar**.

### WordPress

1. Usuarios, tu perfil, bajar hasta **Contraseñas de aplicación**.
2. Nombre: `active-clone`, **Agregar contraseña de aplicación**.
3. Copiar la contraseña con los espacios como aparece.
4. En la app: Conexiones, WordPress, URL del sitio, usuario y contraseña, **Probar**.

### Brevo

1. `app.brevo.com/settings/keys/api`, **Generate a new API key** (v3).
2. Copiar la clave (`xkeysib-...`).
3. Si va a mandar mails, verificar el remitente en **Senders**.
4. En la app: Conexiones, Brevo, pegar la clave, **Probar**.

### Airtable

1. `airtable.com/create/tokens`, **Create token**, nombre `active-clone`.
2. Scopes: `data.records:read` y `data.records:write`.
3. En **Access**, agregar la base que va a usar.
4. Copiar el token (`pat...`).
5. En la app: Conexiones, Airtable, pegar el token, **Probar**.

### Twilio

1. `console.twilio.com`, sección **Account Info**.
2. Copiar **Account SID** y **Auth Token**.
3. Para SMS: tener un número con capacidad de SMS. Para WhatsApp: unirse al sandbox de WhatsApp de Twilio.
4. En la app: Conexiones, Twilio, pegar SID y token, **Probar**.

## 4. Tiempo por app

Medido en reloj de pared, desde el primer archivo hasta los tests en verde. El patrón (leer un plugin existente, copiar la forma) se paga una vez: la primera app de un patrón nuevo cuesta bastante más que la quinta.

| App | Tiempo de escritura | Nota |
| --- | --- | --- |
| Google Docs | 18 s + ~7 min de leer el patrón | Reusa la conexión de Google: no hay plugin nuevo |
| Notion | 37 s | Helpers de texto y bloques |
| WordPress | 19 s | Basic auth sin Buffer |
| WooCommerce | 25 s | Normalización de pedidos y productos |
| Shopify | 30 s | GraphQL con IDs GID y versión configurable |
| Brevo | 20 s | Destinatarios y listas |
| Airtable | 15 s | Fórmulas y campos JSON |
| Twilio | 25 s | Form-encoded y E.164 |
| Trello | 20 s | IDs de 24 caracteres |
| DeepL | 18 s | Host free o pro según la clave |
| Mailchimp | 25 s | Datacenter en el sufijo de la key |
| Klaviyo | 25 s | JSON:API con header de revisión |
| SendGrid | 20 s | Texto plano o plantilla |
| Jotform | 18 s | Respuestas aplanadas por pregunta |
| ClickUp | 18 s | Token sin Bearer |
| ElevenLabs | 25 s | Audio binario a base64 |
| HubSpot | 20 s | Búsqueda por filtros |
| Google Maps | 25 s | Traducción de status de Google |
| Supabase | 25 s | Filtros a sintaxis PostgREST |
| Envia.com | 35 s | Verificar el contrato en docs.envia.com antes de escribir |
| Falabella (ampliar) | 30 s | Acciones Action=..., firma HMAC y POST para stock |
| Siigo | 20 s | /auth contesta 400 con el cuerpo del error, no 401; Partner-Id en todas las llamadas |
| PayPal | 20 s | Token de client credentials con Basic auth; el sandbox y live son hosts y claves distintas |
| Amazon SP-API | 40 s | Firma SigV4 a mano y el token de LWA aparte; conviene comparar la firma contra una implementacion de referencia |

Lo que come tiempo de verdad no es escribir: es verificar contra la API real de cada proveedor, que necesita la cuenta y la clave.

## 5. Reglas que no se negocian

- Sólo los steps importan `server-only`. Nunca `test.ts` ni `index.ts`.
- Los binarios van tipados como `Uint8Array<ArrayBuffer>`.
- Los steps corren con el runtime completo de Node: `node:crypto` y `Buffer` estan disponibles. Lo que no tiene runtime de Node es la funcion de workflow (`"use workflow"`), que solo orquesta steps; ahi si aplica la restriccion. Fuente: https://workflow-sdk.dev/docs/foundations/workflows-and-steps y https://workflow-sdk.dev/docs/errors/node-js-module-in-workflow
- Donde la firma ya esta con Web Crypto (`lib/steps/signatures.ts`: dlocal, redsys, placetopay, falabella) se deja asi: no depende del runtime y se puede probar fuera de Next. No es obligatorio para steps nuevos.
- Nada de SDKs: `fetch` directo, para no sumar dependencias transitivas.

## 6. Cómo se agrega la próxima

1. Crear `plugins/<app>/` con `index.ts`, `credentials.ts`, `api.ts` (helpers puros + request), `test.ts`, `icon.tsx` y `steps/`.
2. Un archivo de step por acción, con `"use step"`, `withStepLogging` y `_integrationType`.
3. `tests/plugins/<app>.test.ts` con `node:test`: normalización, payload inválido y caso vacío.
4. Correr `pnpm discover-plugins` (regenera `plugins/index.ts`, `lib/types/integration.ts` y la lista del README).
5. `pnpm type-check` y la suite del pack.
