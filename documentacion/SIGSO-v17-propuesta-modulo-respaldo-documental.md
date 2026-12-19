# SIGSO v17 — Propuesta: módulo «Respaldo documental»

> Estado: **propuesta para aprobación** (2026-12-18). No hay código todavía.
> Origen: pedido por WhatsApp (14:10–16:06) — un enlace que HomePymes manda al
> cliente para que **él mismo** suba boletas, facturas, contratos y otros
> respaldos, sin clave, desde el celular o el computador, con un espacio para
> comentarios. Lo generan **Francisca y Lisseth** desde SIGSO; el ADM les
> activa el módulo. El formulario de referencia (nombre empresa, RUT, quién
> envía, tipo de documentación, adjuntar, comentarios) es el **piso**, no el
> techo.

---

## 1. La idea en una frase

No es un formulario abierto: es un **pedido de documentos** que la operadora
crea en SIGSO **para un cliente de la base** y **un período**. El enlace ya
sabe quién es la empresa y qué se le pidió; el cliente solo abre, sube y
envía. Todo llega ordenado a SIGSO en **Cliente → Año → Período → Tipo de
documento**.

### Por qué es mucho mejor que el formulario de referencia

| Formulario de referencia | Módulo SIGSO |
|---|---|
| El cliente escribe nombre y RUT (errores, «Empresa SpA» vs «EMPRESA SPA») | La empresa viene de `CAT_CLIENTES`; el cliente solo la ve y confirma |
| Marca casillas de tipo y sube todo a un solo montón | Una tarjeta por documento pedido; cada archivo cae en su tipo |
| No hay forma de saber qué falta | Lista de lo pedido con estado: pendiente / subido / **«este mes no tuve»** / observado / aprobado |
| Se envía todo de una vez (si se corta la señal del celular, se pierde) | Cada archivo sube apenas se elige, con barra de avance y reintento; se puede volver al mismo enlace después |
| Los archivos llegan a un correo o carpeta | Llegan a la ficha del cliente en SIGSO, con aviso a quien lo pidió |
| No hay revisión | La operadora revisa, aprueba u **observa** («la boleta salió borrosa») y el cliente ve qué rehacer en el mismo enlace |
| Cualquiera con el enlace ve el formulario genérico | Enlace secreto, con vencimiento, que se puede anular y reemplazar |

---

## 2. Lo que ya existe en SIGSO y se reutiliza

Revisado en el código actual (rama `finanzas-v2-correccion`):

| Pieza | Dónde | Uso en este módulo |
|---|---|---|
| Maestro de clientes `CAT_CLIENTES` (razón social, RUT, correo, teléfono, estado, bloqueo) | `backend/db/schema.js` | Origen de la empresa del enlace. Se ofrecen solo los **vigentes** (no bloqueados y estado «Activo»), misma regla que Claves de clientes (`credencialesClientes.js`, commit `af41a43`) |
| Alias de clientes (Finanzas) | `finanzasClientes.js` | Buscar al cliente por cómo lo llaman («El Bodegón» → razón social) |
| Almacenamiento R2 | `logica/almacenamiento.js` | Guardar los archivos (`respaldo/<cliente>/<período>/<pedido>/<archivo>`) |
| Validación por firma binaria, nombre seguro, subida idempotente (`clave_subida`), cupos que cuentan las subidas en curso | `logica/archivosSolicitud.js` | Se extrae a un validador común y se amplía (ver §6) |
| Servir archivos con llave por archivo, `nosniff`, `sandbox` | `server/app.js` (`/v1/archivo/<id>?k=`) | Ver y descargar desde SIGSO |
| Token del enlace como en Podcast | `podcastInvitados.js` | Enlace aleatorio, reemplazable con «Enlace nuevo» |
| Bitácora solo-agregar (evidencia ISO) | `PORTAL_REGISTRO` | Bitácora del pedido: abrió, subió, eliminó, envió, IP, dispositivo |
| Correos (Resend), avisos en la app, Web Push | `resend.js`, `notificacionesApp.js`, `portalPush.js` | Avisar a la operadora cuando llega algo; mandar el enlace por correo |
| `pdfkit` (ya es dependencia) | `package.json` | Unir varias fotos de un contrato en un solo PDF |
| Activación de módulos por cuenta | `CUENTAS_PORTAL.modulos`, `cuentasPortal.js` | Nuevo módulo `respaldo_documental` |
| Portal de clientes (contratistas con RUT + PIN) | `portalClientes.js` | **No** se usa para esto: el pedido es «sin clave». A futuro, un cliente con portal podría ver sus pedidos ahí (§10) |

**Ojo con un hallazgo:** el router no aplica `modulos` del lado del servidor
(`cuentasPortal.js` lo dice explícitamente). El módulo nuevo debe **validar
el permiso dentro de su propia lógica** (como hace Finanzas con su lista):
`contexto.super_admin || contexto.modulos.includes('respaldo_documental')`.
Si no, cualquier cuenta con sesión podría llamar sus acciones.

---

## 3. Quién hace qué

| Rol | Puede |
|---|---|
| **ADM / super admin (Luis)** | Activar el módulo a una cuenta (Administración → Cuentas → módulo «Respaldo documental»). Editar el catálogo de tipos de documento y las plantillas. Ver todo |
| **Operadora (Francisca, Lisseth)** | Crear pedidos, copiar / enviar el enlace, ver lo recibido de **todos** los pedidos del módulo (se cubren entre ellas; filtro «Mis pedidos» por defecto), revisar, observar, aprobar, cerrar, anular y reemplazar enlaces, descargar en ZIP |
| **Cliente (sin cuenta)** | Con el enlace: ver lo que se le pidió, subir, marcar «este mes no tuve», comentar, enviar. Solo ve **ese** pedido y lo que él mismo subió en él |

---

## 4. Flujo completo

### 4.1 La operadora crea el pedido (SIGSO, computador)

1. **Respaldo documental → Nuevo pedido.**
2. **Cliente**: buscador por razón social, RUT o alias (solo vigentes). Muestra
   RUT y correo/teléfono registrados.
3. **Período**: mes y año (por defecto el mes anterior: «Noviembre 2026») o
   texto libre para pedidos puntuales («Renta AT2027», «Ingreso de cliente»).
4. **Qué se pide**: se elige una **plantilla** y se ajusta con casillas:
   - *Cierre mensual*: Facturas de compra, Boletas, Servicios básicos (¿se
     facturan?), Arriendos (¿se facturan?), Retiros de socios, Otros gastos o
     movimientos relevantes.
   - *Ingreso de cliente*: Patente comercial, Contratos de arriendo, Contratos
     vigentes, Documentación de trabajadores.
   - *Activos y otros*: Compra de activos fijos (vehículos, maquinaria,
     equipos), Liquidaciones, Documentos de prevención, Otros.
   Cada tipo se puede marcar **obligatorio** u opcional.
5. **Mensaje para el cliente** (opcional, con texto sugerido) y **fecha
   límite** (por defecto 10 días; el enlace vence 30 días después de creado,
   configurable).
6. **Generar** → pantalla con el enlace y tres botones:
   - **Copiar enlace**
   - **Enviar por WhatsApp** (abre WhatsApp con el mensaje ya escrito:
     «Hola {contacto}, te pedimos los documentos de {período} de {empresa}.
     Súbelos aquí, no necesitas clave: {enlace}»). El enlace se manda por
     WhatsApp; **los documentos ya no**.
   - **Enviar por correo** (Resend, al correo del cliente en la base, con
     marca HomePymes).

### 4.2 El cliente sube (página pública, celular primero)

- **Encabezado HomePymes** (logo, colores de marca) y saludo:
  «Hola, **Constructora Ejemplo SpA** · RUT 76.xxx.xxx-x. Te pedimos los
  documentos de **Noviembre 2026**. Fecha límite: 10-dic».
- **Barra de avance**: «3 de 6 listos».
- **Una tarjeta por documento pedido**, con ayuda corta («Fotos o PDF de las
  boletas de compra del mes»). En cada tarjeta:
  - **Tomar foto** (abre la cámara trasera directo) y **Elegir archivos**
    (galería, Archivos, Drive; varios a la vez).
  - Miniaturas de lo subido con su barra de avance; tocar para ver; quitar
    mientras no esté revisado.
  - **«Este mes no tuve»** — vital para contabilidad: distingue «no hubo» de
    «se le olvidó».
  - Pregunta propia del tipo cuando aplica: «¿Estos arriendos se facturan?
    Sí / No».
  - Nota opcional por tarjeta.
- **Otros documentos** (siempre disponible) y **Comentario general**.
- **¿Quién envía?** Nombre (obligatorio), y correo o teléfono (opcional, para
  avisarle si algo se observa). Se recuerda en el dispositivo para la próxima.
- **Enviar a HomePymes** → pantalla de confirmación con folio
  (`RD-2026-0042`), resumen de lo enviado y «puedes volver a este enlace si te
  falta algo». Si dio correo, le llega el comprobante.
- En computador: la misma página a dos columnas y **arrastrar y soltar**
  archivos sobre cada tarjeta.

**Detalles que hacen la diferencia en el celular:**
- Cada archivo **sube apenas se elige**, uno tras otro, con reintento
  automático. Si se cae la señal o cierra la pestaña, lo ya subido queda; al
  volver, sigue donde quedó.
- **Las fotos se comprimen en el teléfono** antes de subir (lado mayor 2000 px,
  JPEG calidad ~0,82): una foto de 4–6 MB queda en ~300–600 KB, legible para
  contabilidad, y sube 10 veces más rápido con datos móviles. Las fotos HEIC
  del iPhone salen como JPEG en el mismo paso.
- **Varias fotos de un mismo documento** (un contrato de 6 hojas) → botón
  «Unir en un PDF» en la tarjeta; el servidor arma el PDF con `pdfkit`.
- Botones grandes (mín. 48 px), una sola columna, texto 16 px (evita el zoom
  de iOS), funciona en modo oscuro, accesible.
- Aviso si el mismo archivo ya se subió (se compara la huella SHA-256).

### 4.3 Llega a SIGSO (operadora)

- **Aviso** en la campana de SIGSO (y push/correo, configurable) a quien creó
  el pedido: «Constructora Ejemplo subió 7 archivos — Noviembre 2026».
- **Bandeja del módulo**: pedidos con estado, cliente, período, avance
  (4/6), última actividad, vence en. Filtros: mías / todas, estado, período,
  cliente. Indicadores arriba: *por revisar*, *esperando al cliente*,
  *vencidos*, *completos este mes*.
- **Detalle del pedido**: tarjetas iguales a las del cliente, con visor
  integrado (imagen y PDF en la misma pantalla, flechas para pasar), y por
  archivo: **Aprobar**, **Observar** (motivo que el cliente verá), **Mover a
  otro tipo** (si lo subió en la tarjeta equivocada), renombrar.
- **Descargar todo (ZIP)** ordenado:
  `76xxxxxx-x_Constructora-Ejemplo/2026-11/Facturas/2026-11_Facturas_003.pdf`.
- **Expediente del cliente**: en la ficha de cada cliente, todos sus períodos
  y documentos, buscables. Esto es el «respaldo» de verdad: deja de vivir en
  WhatsApp y correos.
- **Cerrar pedido** cuando todo está aprobado (el enlace deja de aceptar
  archivos y muestra «Pedido cerrado, gracias»).

### 4.4 Ciclo de estados

```
CREADO ──(cliente abre)──► ABIERTO ──(sube algo)──► EN_CURSO ──(Enviar)──► RECIBIDO
                                                                   │
            ◄──(operadora observa: el enlace se reabre solo para lo observado)── OBSERVADO
RECIBIDO ──(todo aprobado)──► CERRADO
Cualquiera ──(pasa la fecha de vencimiento)──► VENCIDO   (se puede extender)
Cualquiera ──(operadora anula / reemplaza enlace)──► ANULADO
```

Por ítem: `PENDIENTE | SUBIDO | SIN_MOVIMIENTO | OBSERVADO | APROBADO`.

### 4.5 Recordatorios (Fase 2)

Automáticos y opcionales por pedido: 3 días antes del límite, el día del
límite y 2 días después, solo si faltan obligatorios. Por correo; para
WhatsApp, SIGSO muestra a la operadora la lista «para recordar hoy» con el
botón que abre WhatsApp con el mensaje listo (sin API de WhatsApp pagada).

---

## 5. Seguridad del enlace (sin clave, pero cuidado)

1. **Token aleatorio de 24 bytes** (base64url, 32 caracteres). **Decisión de
   construcción:** se guarda tal cual (como las invitaciones del Podcast) para
   que el equipo pueda volver a copiar o reenviar el enlace; si se filtra, «Enlace
   nuevo» lo reemplaza y el anterior deja de servir al instante.
2. El token va en el **fragmento** de la URL
   (`…/documentos.html#t=…`): el navegador no lo manda en el `Referer` ni
   queda en registros de servidores intermedios. La página además lleva
   `noindex` y `Referrer-Policy: no-referrer`.
3. **Exposición mínima si el enlace se reenvía**: el enlace muestra el nombre
   de la empresa, lo pedido y las miniaturas de lo que se subió **en ese
   pedido**. Nunca otros períodos, nunca el expediente, nunca datos de otros
   clientes.
4. **Vencimiento** (30 días por defecto), **anular** y **reemplazar enlace**
   (el viejo deja de funcionar al instante).
5. **Límites**: 150 archivos y 500 MB por pedido; 25 MB por archivo; topes de
   peticiones por IP y por enlace (con `cacheEfimero.js`). Hoy `leerCuerpo_`
   en `app.js` no tiene límite de tamaño: el endpoint nuevo sí debe tenerlo.
6. **Tipo por firma binaria**, nunca por extensión (como hoy).
7. **Bitácora solo-agregar** de cada acción con IP y dispositivo (evidencia
   ISO 9001 y defensa ante «yo sí lo mandé»).
8. **Datos personales** (liquidaciones, documentación de trabajadores): aviso
   breve de tratamiento en la página (Ley 19.628 / Ley 21.719) y los archivos
   solo los ven quienes tienen el módulo.
9. Opcional por pedido (desactivado por defecto, para no meter fricción):
   pedir los 4 primeros dígitos del RUT de la empresa para abrir.

---

## 6. Subida de archivos: decisión técnica

Hoy los adjuntos viajan **en base64 dentro del JSON** de `/v1/accion`. Para
este módulo no conviene: +33 % de peso, todo el archivo en memoria y sin tope
de cuerpo.

**Propuesta:** endpoint propio `POST /v1/respaldo/subir` que recibe el
**binario crudo** (`Content-Type` del archivo, cabeceras `X-Token`,
`X-Item`, `X-Nombre`, `X-Clave-Subida`), corta al pasar 25 MB y lo envía a R2.
Las acciones livianas (abrir pedido, marcar «no tuve», comentar, enviar) sí
van por `/v1/accion` con su propia lista cerrada `ACCIONES_RESPALDO` (mismo
patrón que `ACCIONES_CLIENTE` del portal).

**Tipos aceptados** (ampliación de la lista blanca actual):

| Tipo | Hoy | Agregar | Motivo |
|---|---|---|---|
| JPG, PNG, GIF | ✔ | — | |
| **WEBP** | ✘ | ✔ (firma `RIFF….WEBP`) | Capturas de Android / WhatsApp |
| **HEIC** | ✘ | se convierte a JPG en el teléfono; si llega crudo, se acepta y se guarda tal cual | Fotos de iPhone |
| PDF, Word, Excel, PowerPoint | ✔ | — | |
| **XML** | ✘ | ✔ (empieza con `<?xml` o `<`) | **Facturas electrónicas del SII (DTE)**: es el respaldo más útil para contabilidad |
| **CSV / TXT** | ✘ | ✔ | Cartolas y exportaciones |
| ZIP | ✘ | Fase 2, evaluar | Lotes grandes de XML |

---

## 7. Modelo de datos (SQLite, prefijo `RD_`)

```
RD_TIPOS          tipo_id, nombre, ayuda_cliente, pregunta_extra, orden, activo
RD_PLANTILLAS     plantilla_id, nombre, tipos (JSON [{tipo_id, obligatorio}]), activo
RD_PEDIDOS        pedido_id, folio, cliente_id, cliente_nombre, cliente_rut,   ← foto de la empresa al crear
                  periodo (YYYY-MM o texto), titulo, mensaje, token, estado,
                  fecha_limite, vence_en, canal_envio, creado_por, fecha_creacion,
                  primera_apertura, ultima_actividad, fecha_envio_cliente,
                  remitente_nombre, remitente_contacto, comentario_general,
                  cerrado_por, fecha_cierre, recordatorios (JSON)
RD_ITEMS          item_id, pedido_id, tipo_id, nombre, obligatorio, estado,
                  respuesta_extra, nota_cliente, observacion, revisado_por, fecha_revision
RD_ARCHIVOS       archivo_id, pedido_id, item_id, cliente_id, nombre_original,
                  nombre_ordenado, clave_r2, llave, mime, bytes, sha256, clave_subida,
                  subido_en, ip, dispositivo, estado_revision, observacion, eliminado
RD_REGISTRO       registro_id, timestamp, pedido_id, actor (CLIENTE | correo), accion,
                  detalle, ip, dispositivo          ← solo agregar
```

Clave R2: `respaldo/<cliente_id>/<periodo>/<pedido_id>/<archivo_id>`.
`cliente_id` en `RD_ARCHIVOS` permite armar el expediente del cliente sin
recorrer pedidos.

---

## 8. Piezas de código

**Backend**
- `backend/db/schema.js` — tablas `RD_*` y semilla de tipos y plantillas.
- `backend/logica/respaldoDocumental.js` — lado operadora (crear, listar,
  detalle, revisar, observar, cerrar, anular, reemplazar enlace, ZIP,
  expediente). Valida el módulo adentro.
- `backend/logica/respaldoPublico.js` — lado cliente (`ACCIONES_RESPALDO`:
  abrir, marcar sin movimiento, nota, quitar archivo, enviar) + subida binaria.
- `backend/logica/validarArchivo.js` — firma binaria y tipos, extraído de
  `archivosSolicitud.js` (que pasa a usarlo, sin cambiar su comportamiento).
- `backend/server/app.js` — ruta `POST /v1/respaldo/subir` con tope de tamaño;
  `router.js` — despacho de `ACCIONES_RESPALDO` y de las acciones de operadora.
- `cuentasPortal.js` — `respaldo_documental` en `MODULOS_VALIDOS` (en ningún
  rol por defecto, como `hompy`).
- Pruebas en `backend/test/` (token, vencimiento, cupos, tipos, permisos,
  que un enlace no vea otro pedido, idempotencia de la subida).

**Frontend**
- `frontend/documentos.html` + `js/respaldo-cliente.js` + CSS — la página
  pública con marca HomePymes (PWA liviana, sin dependencias).
- `frontend/js/respaldo-v2.js` — el módulo en la columna de SIGSO (bandeja,
  nuevo pedido, detalle con visor, expediente).
- Entrada en `barra-lateral.js` y en el panel de cuentas de Administración.

---

## 9. Plan por fases

| Fase | Entrega | Para usar ya |
|---|---|---|
| **1 — Núcleo** | Tablas, catálogo y plantillas sembradas, crear pedido desde la base de clientes, enlace con copiar/WhatsApp/correo, página del cliente completa (celular y PC, compresión de fotos, subida por archivo, «no tuve», comentarios, confirmación), llegada a SIGSO con aviso, bandeja y detalle con visor, activación del módulo por ADM | Sí: Francisca y Lisseth pueden pedir y recibir |
| **2 — Revisión y orden** | Aprobar / observar con reapertura para el cliente, cerrar, ZIP ordenado, expediente por cliente, recordatorios, unir fotos en PDF, indicadores del mes, extender / reemplazar enlace | |
| **3 — Integración** | Vincular documentos a Finanzas (ficha del cliente, operaciones) y Control interno; lectura de XML del SII (RUT emisor, folio, monto) para pre-clasificar; pedidos recurrentes automáticos cada mes; ver sus pedidos desde el Portal de clientes | |

---

## 10. Decisiones que necesito antes de construir

1. **Enlace por pedido (recomendado) o buzón permanente por cliente.**
   Recomendación: por pedido y período (ordena, vence, se cierra); el buzón
   permanente queda para la Fase 3.
2. **Vigencia por defecto** del enlace: 30 días (recomendado).
3. **¿El cliente puede ver y quitar lo que subió?** Recomendado: sí, hasta que
   la operadora lo revise.
4. **Tipos y plantillas definitivos**: validar con Francisca y Lisseth la
   lista de §4.1 (y si «Retiros de socios» pide monto además del respaldo).
5. **Dominio del enlace**: hoy sería `ctrly.cl` / GitHub Pages. Para que el
   cliente vea «HomePymes» también en la dirección, conviene un subdominio
   tipo `documentos.homepymes.cl` apuntando a la página (solo DNS).
6. **Logo oficial de HomePymes** en SVG o PNG con fondo transparente, y
   colores de marca si hay manual.
7. **Avisos a la operadora**: campana siempre; ¿también correo y push?


## Estado de la construcción (18-12-2026)

Fase 1 construida en la rama `feat/respaldo-documental`:
- Backend: `backend/logica/respaldoDocumental.js`, tablas `RD_*` en `schema.js`,
  rutas `POST /v1/respaldo/subir` y `GET /v1/respaldo/archivo/<id>?k=` en `app.js`,
  acciones en `router.js`, módulo `respaldo_documental` en `cuentasPortal.js`.
- Cliente: `frontend/documentos.html` + `js/respaldo-publico.js` + `css/respaldo-publico.css`,
  logo oficial en `frontend/assets/homepymes/`. Colores: base #1F2131, principal #DA8509.
- Equipo: `frontend/js/respaldo-v2.js` + `css/v2/respaldo-v2.css`, registrado en la
  plataforma (grupo Gestión) y en Administración › Personas (módulo asignable).
- Pruebas: `backend/test/respaldo-documental.test.js` (10 casos).
- El cliente nunca escribe su nombre ni su RUT: salen del maestro de clientes
  (respuesta a lo conversado con Lisseth: «se presta a que pongan el nombre mal, lo mismo el RUT»).
- Para producción falta: variable `RESEND_FROM_HOMEPYMES` si el correo debe salir
  con remitente HomePymes (si no, sale con el de SIGSO), y dar el módulo a Francisca y Lisseth.


## v18: ajustes del equipo y Fase 2 (19-12-2026, rama `feat/respaldo-v18-mejoras`)

**Lo que pidió el equipo**
- Catálogo: salen *Facturas de compra*, *Contratos de arriendo*, *Contratos vigentes* y
  *Liquidaciones*. Se desactivan (no se borran), así los pedidos viejos siguen intactos.
  La migración corre una sola vez (marca `catalogo_v18` en `RD_CONFIG`).
- *Retiros de socios* pide el **monto** (`respuesta_tipo = MONTO`): el cliente escribe
  «¿Cuánto retiraron en total?» y con eso basta, aunque no tenga comprobante.
- El campo de contacto al enviar quedó como «Correo» (antes «Correo o teléfono»).
  **Por confirmar** que esto es lo que significaba «quitar número».

**Catálogo editable** (pestaña *Catálogo*, solo con el módulo asignado)
- Documentos: crear, editar, ordenar, desactivar y eliminar (borrado suave: sale de las
  plantillas; los pedidos que ya lo tienen no cambian). *Otros documentos* es fijo.
- Cada documento tiene carpeta (`grupo`) y tipo de respuesta: ninguna, Sí/No, monto o texto corto.
- Plantillas (`RD_PLANTILLAS`): crear, editar y eliminar; marcan de una vez los documentos y cuáles son obligatorios.
- Cada cambio queda en `RD_REGISTRO` con `pedido_id = 'CATALOGO'`.

**iPhone** (no subía; mostraba «Sin conexión»)
- Causa: Safari invalida el `File` elegido cuando se limpia o se vuelve a pintar el
  `<input type=file>`; la subida salía con status 0. Ahora los bytes se copian a un `Blob`
  apenas se eligen, antes de limpiar nada.
- Además: reintentos automáticos (6, con espera creciente) y reanudación al volver la señal
  o la app (`online`, `visibilitychange`, `pageshow`); respaldo con `<img>` si
  `createImageBitmap` falla; preflight CORS cacheado 24 h (`Access-Control-Max-Age`).
- **Falta probarlo en un iPhone real** después de publicar.

**Formulario del cliente con la marca HomePymes**: cabecera con el logo oficial, portada
azul con anillo de avance, pasos «Cómo funciona», tarjetas con color según estado, barra
fija abajo en el teléfono y pie con el isotipo.

**Documentación del cliente** (pestaña *Documentación de clientes*)
- Lista de clientes con documentación: períodos, archivos, peso, abiertos y por revisar; búsqueda por nombre o RUT.
- Expediente por cliente (`respaldoExpediente`): filtro por año, vista **por período**
  (año → período → carpeta → documento → archivos) o **por carpeta** (carpeta → documento → períodos),
  y búsqueda por documento o nombre de archivo.
- **ZIP ordenado** (`POST /v1/respaldo/zip`): de un pedido, de un año o de todo el cliente.
  Rutas `RUT_Nombre/Período/Carpeta/Documento/archivo`; si algún archivo no se pudo leer va un `FALTAN.txt`.

**Recordatorios**: en *Pedidos* aparece «Para recordar hoy» con los pedidos abiertos a los
que les falta algo obligatorio y cuyo plazo vence en 2 días o ya venció (o sin plazo y con
más de 7 días). Botón de WhatsApp con el mensaje y el enlace listos; no se repite antes de 2 días.

**Pruebas**: `backend/test/respaldo-documental-v18.test.js` (7 casos) además de los 11 de la v17.

**Queda para después**: unir varias fotos en un PDF, y recordatorios automáticos por correo.

## v19: el cliente ve el departamento, no a la persona (19-12-2026, rama `feat/respaldo-departamento`)

Pedido del equipo: el cliente no debe leer «Te lo pidió Francisca», sino el departamento que pide.

- **Departamentos editables.** En **Catálogo › Departamentos que piden** se agregan, renombran, ordenan y eliminan (mínimo uno, hasta 20, sin repetidos). Se guardan en `RD_CONFIG` (clave `departamentos`, JSON). La lista parte con «Departamento de Contabilidad». Acción nueva: `respaldoGuardarDepartamentos` (re-verifica el módulo).
- **Al crear un pedido** (paso 4, «Quién pide, mensaje y plazo») se elige el departamento. Se propone el último que usó esa persona, o el primero de la lista. Se guarda en la columna nueva `RD_PEDIDOS.departamento`.
- **En el detalle del pedido** se ve «Lo pide (ve el cliente)» con el botón **Cambiar** (acción `DEPARTAMENTO` de `respaldoGestionarPedido`, queda en el registro) y aparte «Lo creó», con el nombre de la persona, solo para el equipo.
- **Lo que ve el cliente:**
  - Enlace: «Te lo pide el Departamento de Contabilidad».
  - Comprobante: «El Departamento de Contabilidad ya tiene tus documentos…».
  - WhatsApp y recordatorio: «te escribimos desde el Departamento de Contabilidad de HomePymes».
  - Firma del correo: «Departamento de Contabilidad · HomePymes».
  La vista pública ya no envía el nombre de la persona (`pedido_por` se reemplazó por `departamento`).
- **Pedidos anteriores a v19**, sin departamento, muestran «HomePymes». Renombrar o quitar un departamento no cambia los pedidos ya creados.
- Pruebas: `backend/test/respaldo-documental-v19.test.js`.
