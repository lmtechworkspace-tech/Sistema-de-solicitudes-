# API de videos de la Biblioteca SIGSO

Para que otro sistema interno muestre o copie los videos oficiales del grupo (GDE, RLD,
HomePymes Digital, AyB…) **sin entrar a SIGSO**. Solo lectura.

## Acceso

- **Base:** `https://api.ctrly.cl/v1/biblioteca/videos`
- **Clave:** la crea un administrador de SIGSO en *Biblioteca › Catálogo › Acceso por API*.
  Empieza con `sigso_bib_`, se muestra **una sola vez** y se puede revocar en cualquier momento.
- Mándala en una cabecera (nunca en la URL):

```
Authorization: Bearer sigso_bib_xxxxxxxxxxxxxxxx
```

(también sirve `X-Api-Key: sigso_bib_…`). **Llámala desde tu servidor**, no desde el
navegador: la clave no debe quedar visible en el código de una página.

## Rutas

| Ruta | Qué devuelve |
|---|---|
| `GET /v1/biblioteca/videos` | Todos los videos disponibles |
| `GET /v1/biblioteca/videos?empresa=RLD` | Filtrar por empresa: `GDE`, `RLD`, `HomePymes Digital`, `AyB`, `Vida de Contratistas` (incluye el material interno de esa marca, si la clave lo recibe) |
| `GET /v1/biblioteca/videos?tipo=capacitacion` | Filtrar por tipo: `comercial`, `capacitacion`, `soporte`, `redes`, `curso`, `interno` |
| `GET /v1/biblioteca/videos?uso=interno` | Solo material interno (`uso=clientes`: solo el de clientes) |
| `GET /v1/biblioteca/videos?desde=2026-12-01` | Solo los actualizados desde esa fecha (ISO) |
| `GET /v1/biblioteca/videos/GDE-13` | Un video por su código |

Los filtros se pueden combinar.

## Respuesta

```json
{
  "ok": true,
  "data": {
    "total": 64,
    "generado_en": "2026-12-07T18:20:00.000Z",
    "no_disponibles": ["GDE-01", "GDE-02", "..."],
    "videos": [
      {
        "uso": "clientes",
        "marca": "GDE",
        "codigo": "GDE-13",
        "titulo": "Presentación para mandantes (v2)",
        "empresa": "GDE",
        "tipo": "comercial",
        "tipo_nombre": "Comercial",
        "para_quien": "Gerencia de mandante",
        "cuando_enviarlo": "Reunión con mandante (sin prevención en terreno)",
        "duracion": "7:11",
        "duracion_segundos": 431,
        "formato": "16:9",
        "version": 2,
        "version_fecha": "2026-12-01",
        "actualizado_en": "2026-12-01T21:54:00.000Z",
        "fuente": "drive",
        "drive_id": "1rzA0VZ…",
        "ver": "https://drive.google.com/file/d/1rzA0VZ…/view",
        "incrustar": "https://drive.google.com/file/d/1rzA0VZ…/preview",
        "descargar": "https://drive.google.com/uc?export=download&id=1rzA0VZ…",
        "miniatura": "https://drive.google.com/thumbnail?id=1rzA0VZ…&sz=w640",
        "whatsapp": null,
        "resumen": "Presentación de GDE para gerencias de empresas mandantes…",
        "claves": ["Ejemplo real del proceso de ingreso de un contratista", "…"],
        "enviar_a": "Gerentes generales, de operaciones…",
        "no_enviar": "Empresas contratistas (para ellas va GDE-14)…",
        "relacionados": ["GDE-05", "GDE-03"],
        "versiones": [{ "numero": 2, "fecha": "2026-12-01", "cambios": "…" }]
      }
    ]
  }
}
```

- **`incrustar`**: para mostrarlo en tu plataforma con
  `<iframe src="…/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>`.
- **`descargar`**: el archivo .mp4, si prefieres copiarlo a tu propio almacenamiento
  (todos pesan menos de 100 MB, así que Drive lo entrega directo).
- **`whatsapp`**: si existe, una versión liviana del mismo video, con los mismos campos
  (`ver`, `incrustar`, `descargar`, `miniatura`).
- **`fuente`**: `drive` (casi todos), `youtube` (`incrustar` = embed de YouTube, sin descarga)
  o `web` (un curso: solo `ver`).
- **`no_disponibles`**: códigos que existen en el catálogo pero ya no se comparten
  (retirados, en revisión, sin archivo o restringidos). Si los tienes, sácalos.

## Qué sale y qué no

Depende de la clave (lo decide un administrador en SIGSO):

- **Solo clientes** (lo normal): lo que el equipo puede enviar a un cliente — material
  **vigente**, con link, para todo el personal.
- **Clientes + interno**: además, los videos **internos** del grupo (procesos, cómo
  capacitar, etc.; códigos `INT-…`). Solo para plataformas internas, que no ven clientes.

Cada video trae `uso`: `clientes` o `interno`. **Muéstrale a clientes solo los de
`uso: "clientes"`.** En lo interno, `empresa` es `Interno` y la marca a la que pertenece
viene en `marca` (por ejemplo `RLD`). `data.incluye_interno` dice qué recibe tu clave.

**Nunca** salen los retirados, los que están en revisión ni los restringidos a ciertas
personas o áreas.

## Estable y rápido

- El **código** de cada video (`GDE-13`) no cambia nunca: úsalo como identificador.
- El **link de Drive tampoco cambia** cuando sale una versión nueva (se sube encima del
  mismo archivo): lo que cambia es `version`, `version_fecha` y `actualizado_en`.
- Cada respuesta trae `ETag`. Mándalo de vuelta en `If-None-Match`: si nada cambió,
  la API responde **304** sin cuerpo.
- Sincronización recomendada: una vez al día (o cada hora) pide la lista completa con
  `If-None-Match`; si llega 200, reemplaza tu copia y quita los `no_disponibles`.
- Límite: 300 consultas por minuto por clave (sobre eso responde 429).

## Errores

| Código | Cuándo |
|---|---|
| 401 | Falta la clave, es incorrecta o fue revocada |
| 404 | No hay un video disponible con ese código |
| 400 | `desde` no es una fecha válida |
| 429 | Demasiadas consultas en un minuto |

Siempre en la forma `{ "ok": false, "error": "mensaje" }`.

## Ejemplo

```bash
curl -H "Authorization: Bearer $SIGSO_CLAVE" "https://api.ctrly.cl/v1/biblioteca/videos?empresa=RLD"
```

```js
const r = await fetch('https://api.ctrly.cl/v1/biblioteca/videos', {
  headers: { Authorization: 'Bearer ' + process.env.SIGSO_CLAVE, 'If-None-Match': etagGuardado || '' }
});
if (r.status === 200) { etagGuardado = r.headers.get('etag'); const { data } = await r.json(); /* guardar data.videos */ }
```
