# Cumplimiento de jefaturas: privacidad, descriptores de cargo y pendientes de las minutas

Fecha: 20-12-2026. Rama: `feat/cumplimiento-privacidad-descriptores`.
Fuentes: minutas del 15-12 y del 18-12 (con sus transcripciones) y `ANALISIS-cambios-reunion-15-12.md` (P1–P11).

## 1. Qué se cambió en esta rama

### 1.1 Las tareas de una jefatura no las ven las otras

Antes, el resumen (`cmpTablero`) mandaba al navegador las tareas y conteos de todas las jefaturas. Además, cualquier jefatura podía abrir la ficha de otra (`cmpDetalleJefatura`) y ver las tareas de las demás en las reuniones (`cmpReuniones`).

Ahora:

| Quién | Ve el % de | Ve las tareas de |
|---|---|---|
| Director y administradores del módulo | todas | todas |
| Jefatura | todas (para la competencia) | las suyas y las de su gente directa (según JEFATURAS) |
| Persona sin equipo | todas | las suyas |

- El recorte se hace en el servidor (`recortarTablero_`). De otra jefatura solo llegan el nombre, el área, el % (total, del cargo, extra), el semáforo y la diferencia con el mes anterior. Ni tareas ni conteos.
- `cmpDetalleJefatura` responde «Las tareas de otra jefatura no se comparten: en el resumen ves solo su %».
- `cmpReuniones` muestra a cada uno solo lo suyo y lo de su gente.
- En pantalla, la fila de otra jefatura muestra su % y el aviso «Sus tareas no se comparten: solo su %». La fila propia va destacada con «Tú». Los totales de arriba pasan a decir «tú y tu gente».
- Pruebas: `backend/test/cumplimiento-jefaturas-privacidad.test.js` (P01–P03). Se ajustaron A07 y A15, que daban por hecho que una jefatura veía a otra.

### 1.2 Descriptores de cargo → «Actividades del cargo» y «Tareas extra»

La minuta del 18-12 (punto 1) lo dice así: **«Dos partes del %: actividades diarias según el descriptor de cargo y tareas extra que asigna el Director»**. Esto ya existía en la base como «fijas» y «variables» (etapa 1, PR #25). Lo que faltaba:

1. **Vocabulario de la reunión.** En toda la pantalla, «Fijas» pasa a ser **Del cargo** y «Variables» pasa a ser **Extra**. En *Mis tareas* hay dos tarjetas separadas, *Actividades del cargo* y *Tareas extra*. Las fórmulas no cambian.
2. **Regla «Cada día hábil».** Una actividad diaria («revisar la asistencia») genera una tarea por día hábil. Para no llenar la lista, SIGSO crea solo las de los próximos 7 días, y el proceso diario va sumando las siguientes.
3. **Nueva pestaña «Descriptores de cargo».**
   - Muestra a cada persona del módulo (sin el Director, que no se mide) con su estado: sin ficha en Calidad, falta el descriptor, sin actividades, en parte o al día.
   - Las personas aparecen en este orden: primero las jefaturas, y dentro de ellas, lo que se puede hacer ya.
   - Lee el descriptor vigente de Calidad › Personas (SGC_DESCRIPTORES: funciones e ítems de responsabilidades).
4. **«Pasar funciones».**
   - Abre el descriptor de la persona: cada función trae casilla, texto editable y una frecuencia sugerida a partir del texto. Ejemplos: «diariamente» se vuelve *Cada día hábil*, «cada lunes» se vuelve *Cada semana, lunes*, «el día 15» se vuelve *Día fijo 15*, y «cierre de mes» se vuelve *Último hábil*.
   - Lo eventual («cuando ocurra») viene desmarcado.
   - Con un clic, todas las funciones marcadas pasan a ser actividades del cargo.
   - Lo que guarda el Director queda aprobado. Lo que guarda el administrador espera la aprobación del Director, igual que hoy.
   - Si hay una línea con error, no se guarda ninguna.
5. **Para el día a día de cada jefatura:**
   - Arriba de *Mis tareas* aparece la franja **«Para hoy: N tareas»**, con lo atrasado y lo que vence hoy.
   - El botón **«Marcar hechas»** sirve para cerrar varias de una vez con un solo comentario de evidencia. Esto responde al «cada jefatura entra a SIGSO, comenta lo que hizo y marca sus tareas».
   - Las cumplidas se resumen: se ven 6 y el resto queda en «ver más».
   - La planilla exportada lleva una columna *Tipo* (del cargo / extra).

Acciones nuevas: `cmpDescriptores` (lectura), `cmpCrearDesdeDescriptor` y `cmpCerrarVarios`. Pruebas: P04–P07.

Verificado:
- `npm test`: 2336 pruebas, 0 fallas, 7 omitidas (los datos del paquete no están versionados).
- Navegador con datos de prueba locales: resumen como jefatura y como Director, *Mis tareas*, «Marcar hechas», pestaña Descriptores y «Pasar funciones» (escritorio y móvil).

## 2. Qué falta para que el % del cargo funcione en producción (datos, no código)

| Persona | Descriptor | Qué hacer |
|---|---|---|
| Valentina, Camila, Lisseth | Ya existen (minuta 18-12) | Revisar que estén en Calidad › Personas con `usuario_email`. Después: Descriptores de cargo › «Pasar funciones». |
| Hernán | Falta (compromiso 2, propuesta 23-12) | Cuando lo envíe: cargarlo en Calidad › Personas y pasar funciones. |
| Leo | Falta (compromiso 2, propuesta 23-12) | Igual que Hernán. |
| Constanza | Lo crea Luis (compromiso 3, propuesta 31-12) | Sus tres tareas principales: manejar la plataforma completa, capacitar y dar soporte. Se completan con lo que envíe Hernán (compromiso 4). |
| Practicantes y equipos | — | Solo si el Director quiere medirlos: requiere que estén en JEFATURAS bajo su jefatura. |

Mientras una persona no tenga actividades del cargo, su % es solo el de las extra (regla ya vigente).

## 3. Pendientes de las minutas que siguen sin construirse

Del análisis del 15-12 (la etapa 1, P1–P5, ya está en producción):

| # | Pedido | Estado | Propuesta |
|---|---|---|---|
| P6 | Cada jefatura controla a su gente y recibe un resumen diario de lo que no se hizo | **Parcial.** La jefatura ya ve las tareas de su gente (resumen y ficha), y esta rama lo deja explícito. Falta el resumen de las 18:00 por equipo. | Sumar al correo de la tarde la sección «Tu gente: hoy no se hizo…». |
| P7 | El porqué del %: el informe explica lo que faltó | No existe | Al vencer sin cumplir, pedir un motivo corto. El informe del mes lo lista junto al %. |
| P8 | «No alcanzo»: avisar antes de que venza | No existe | Botón en la tarea con motivo y propuesta (reprogramar, derivar, apoyo). Le llega a la jefatura o al Director. |
| P9 | Alertas | Hay recordatorio diario a las 08:00 | Sumar: actividad del cargo que vence mañana, tarea de tu gente vencida y «No alcanzo» sin resolver por más de 2 días. |
| P10 | Delegar con «Con copia a» (vacaciones) | No existe | Campo en la tarea: recibe las alertas, no cuenta en su %. Útil para el punto 7 del 18-12 («delegación llena antes de salir»). |
| P11 | Constancia de los acuerdos (cada uno confirma) | No existe | En Minutas: «Enterado» por responsable, con aviso a las 48 h. |

Pedidos nuevos del 18-12:

| Pedido (punto de la minuta) | Propuesta |
|---|---|
| Revisión del Director cada 15 días (p. 1) | Vista «Quincena» en el resumen: % al día 15 y al cierre, con lo que cambió entre ambos. |
| % para aprobar vacaciones, con umbral de 70 % u 80 % por definir (p. 7 y 11) | Cuando el Director decida el umbral: un ajuste `umbral_vacaciones` y la marca «Cumple / no cumple para vacaciones» en la ficha, con el promedio de los últimos 3 meses. **Decisión del Director.** |
| Ideas para tareas diarias: reporte mensual de visitas a terreno (p. 9, compromiso 16) | Con la regla «Cada día hábil» y las actividades del cargo ya se puede medir lo diario. El reporte de visitas depende del calendario de salidas a terreno, que está fuera de este módulo: se propone como mejora aparte. |
| Las tareas pasan después al Intranet (p. 1) | No se construye nada ahora. Hay que mantener las acciones `cmp*` estables para poder exportarlas. |

## 4. Orden sugerido para la siguiente etapa

1. Cargar los descriptores que faltan y pasar sus funciones (datos, ninguna línea de código).
2. P8 + P9 + P7: «No alcanzo», alertas nuevas y motivo de lo no cumplido. Es lo que más pidió el Director y le da contenido a la revisión quincenal.
3. P10 «Con copia a», antes de las vacaciones de febrero.
4. Umbral de vacaciones, cuando el Director lo defina.
5. P11 en Minutas.
