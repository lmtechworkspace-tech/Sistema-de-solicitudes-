# SPEC — Módulo de % de cumplimiento de jefaturas

Versión 1.0 · 14-12-2026 · Autor funcional: Luis Mendoza (Analista de Control) · Desarrollo: Leo Estay · Aprobación: Rogelio Álvarez (Director)

---

## 1. Resumen

Construir un módulo nuevo, independiente del módulo de Minutas de SIGSO, que calcule **cada quincena un porcentaje de cumplimiento por jefatura** y lo muestre en un tablero que se revisa en reunión. El porcentaje junta tres componentes:

1. **Compromisos** puntuales acordados en reuniones (con fecha y responsable con nombre).
2. **Funciones recurrentes** del cargo (salidas a terreno, visitas, capacitaciones, reuniones, metas).
3. **Equipo**: cumplimiento y puntualidad de las personas a cargo.

El módulo de Minutas se elimina. Los compromisos abiertos que tenía se importan una sola vez, ya depurados (`data/compromisos_abiertos.json`).

Principio rector: **los números siempre deben cuadrar**. La suma de los estados es igual al total, en toda vista y en todo nivel de agregación.

---

## 2. Contexto y problema

### 2.1 Qué pidió el Director (reunión del 14-12-2026)

- Un cuadro por jefatura con su porcentaje de cumplimiento: Hernán González, Lisseth Vílchez, Camila Peña, Valentina, Leo, Constanza y cualquier persona con gente a cargo.
- El porcentaje sale de una **lista de funciones** asignadas a cada jefatura: salidas a terreno, visitas, cumplir metas, reuniones, capacitaciones.
- **El equipo suma a la jefatura**: si su gente llega tarde o no cumple, baja el porcentaje de la jefatura.
- Se revisa en una **reunión quincenal** con los cuadros a la vista. Con el porcentaje más bajo se busca hacia atrás cuál fue el problema (por ejemplo, si dependió de otra persona).
- Se expone el cumplimiento "en el buen sentido": para corregir, no para castigar. Sin excusas.
- Será la base de las **evaluaciones trimestrales** y de las **bonificaciones 2027**.
- Leo lo desarrolla.

### 2.2 Por qué no sirve el módulo de Minutas (diagnóstico con datos reales)

El Director notó que los números de las minutas no coincidían. Causa principal: las tarjetas de estado (Cumplidos, En curso, Vencidos, Sin fecha) **no incluyen los compromisos pendientes con fecha futura**, así que no suman el total.

| Minuta | Total | Cumplidos | En curso | Vencidos | Sin fecha | Suma tarjetas | Faltan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MIN-2026-01 Cierre de año | 38 | 16 | 3 | 2 | 10 | 31 | 7 |
| MIN-2026-03 Planificación 2027 | 14 | 4 | 0 | 0 | 7 | 11 | 3 |
| MIN-2026-04 Reunión semanal 11-12 | 11 | 0 | 1 | 0 | 4 | 5 | 6 |

Fuente: PDF generados por SIGSO el 14-12-2026 (`data/diagnostico_minutas.json`).

Otros problemas que el módulo nuevo debe evitar:

1. **Compromisos sin fecha**: 21 de 63 (33%). Nunca vencen, pero bajan el % porque cuentan en el total.
2. **El % es por minuta, no por persona**: "42% cumplido" (16/38) mezcla tareas del Director, de Luis, de Valentina y de "Encargados".
3. **Responsables genéricos**: "Encargados", "Todos", "Jefes de departamento", "Director" sin cuenta. No se pueden atribuir.
4. **Compartidos ambiguos**: un compromiso con 2 o 3 responsables cuenta una vez; no se sabe cómo afecta a cada uno.
5. **Duplicados entre minutas**: la misma tarea aparece en varias minutas y se cuenta más de una vez.
6. **Cumplidos parciales**: la planilla financiera figura cumplida, pero falta cuadrar septiembre a noviembre.
7. **Fecha de cumplimiento poco confiable**: muchos se marcaron juntos el 11-12; no se sabe si fueron a tiempo.
8. **Plazos en texto libre**: "Dic 2026" se transformaba en 31-12; "Lo antes posible" o "Desde ya" quedaban sin fecha.

---

## 3. Alcance

### Incluye

- Registro de compromisos con un responsable principal con nombre, apoyos, fecha límite obligatoria, evidencia y estado.
- Catálogo de funciones recurrentes por cargo, con meta por período, y registro de lo realizado.
- Componente de equipo (cumplimiento de las personas a cargo y puntualidad).
- Cálculo quincenal del % por persona y por jefatura, con cierre (congelado) al fin de cada quincena.
- Tablero quincenal con semáforo, detalle por jefatura, detalle del equipo, bloqueos e histórico.
- Reprogramaciones con motivo y aprobación.
- Marcado "bloqueado por" para trasladar el atraso a quien corresponde.
- Importación única de los compromisos abiertos de las minutas (ya depurados en `data/`).
- Exportación del tablero y del detalle (PDF o planilla) para la reunión.

### No incluye (por ahora)

- Cálculo de bonos en dinero (solo se entrega el promedio trimestral como insumo).
- Redacción de minutas de reunión (el módulo registra compromisos, no actas).
- Evaluación de desempeño cualitativa.

---

## 4. Usuarios y permisos

| Rol | Quiénes | Puede |
| --- | --- | --- |
| Director | Rogelio Álvarez | Ver todo. Aprobar catálogo de funciones, pesos y semáforo. Resolver discrepancias. Aprobar reprogramaciones de jefaturas |
| Administrador del módulo | Luis Mendoza | Ver todo. Crear y editar compromisos. Aprobar reprogramaciones. Validar evidencias. Cerrar quincenas. Editar configuración (con visto bueno del Director) |
| Jefatura | Hernán, Lisseth, Camila, Valentina, Leo, Constanza | Ver su tablero y el de su equipo. Marcar avances y cerrar sus compromisos con evidencia. Registrar funciones realizadas. Solicitar reprogramación. Marcar "bloqueado por" |
| Integrante de equipo | Personas a cargo de una jefatura | Ver sus propios compromisos. Marcar avance y cerrar con evidencia |
| Desarrollo | Leo | Mantener el módulo (no altera datos de cumplimiento) |

Reglas de visibilidad: en la reunión quincenal el tablero de todas las jefaturas es visible para todas (así lo pidió el Director). El detalle de un integrante de equipo solo lo ven su jefatura, Luis y el Director.

---

## 5. Entidades

### 5.1 Persona

- `id`, `nombre`, `cargo`, `empresa` (HomePymes, RLD, Grupo), `area`, `jefatura_id` (a quién reporta), `es_jefatura` (bool), `cuenta_usuario`, `activo`.
- Una persona sin cuenta no puede ser responsable principal. Si hoy no tiene cuenta, se crea antes de asignarle compromisos.

### 5.2 Jefatura

- Es una persona con `es_jefatura = true` y al menos una función en el catálogo. Su equipo son las personas con `jefatura_id` igual a su `id`.

### 5.3 Compromiso

- `id`, `codigo` (ej. `CMP-2026-0001`), `texto` (verbo + resultado verificable), `detalle`, `origen_tipo` (reunión, minuta importada, tarea directa), `origen_ref` (ej. "Reunión Director–Luis 14-12-2026"), `responsables_principales[]` (1 a 2 personas), `apoyos[]`, `fecha_limite` (obligatoria, fecha), `estado`, `fecha_cierre_real`, `evidencias[]`, `bloqueado_por_id`, `bloqueo_motivo`, `creado_por`, `creado_en`, `actualizado_en`.
- **No existe compromiso sin fecha publicado.** Sin fecha queda como `borrador` y no entra a ningún conteo ni cálculo.

### 5.4 Reprogramación

- `id`, `compromiso_id`, `fecha_anterior`, `fecha_nueva`, `motivo`, `solicitado_por`, `aprobado_por`, `aprobado_en`, `numero` (1, 2, …).

### 5.5 Función (catálogo)

- `id`, `cargo` o `persona_id`, `nombre`, `descripcion`, `frecuencia` (semanal, quincenal, mensual), `meta_cantidad` por período, `unidad` (salidas, visitas, capacitaciones, reuniones, % de meta de venta…), `fuente_dato` (manual, reporte de terreno ADM GDE, asistencia GDE…), `aprobada_por_director` (bool), `vigente_desde`.

### 5.6 Registro de función

- `id`, `funcion_id`, `persona_id`, `periodo_id`, `cantidad_realizada`, `evidencias[]`, `registrado_por`, `registrado_en`.

### 5.7 Período

- `id`, `tipo` = quincena, `inicio`, `fin`, `estado` (abierto, cerrado), `cerrado_por`, `cerrado_en`.
- Quincenas: del 1 al 15 y del 16 al último día del mes.

### 5.8 Resultado de período (congelado)

- `periodo_id`, `persona_id`, `pct_compromisos`, `pct_funciones`, `pct_equipo`, `pct_total`, `semaforo`, `detalle_json` (qué entró al cálculo), `calculado_en`.
- Al cerrar la quincena el resultado se congela; cambios posteriores no lo alteran (quedan en la quincena siguiente o como ajuste auditado).

### 5.9 Evidencia

- `id`, `tipo` (archivo, enlace, comentario), `url_o_texto`, `subido_por`, `subido_en`.

### 5.10 Bitácora (auditoría)

- Todo cambio de estado, fecha, responsable o configuración queda con usuario, fecha y valor anterior.

---

## 6. Estados del compromiso

Cada compromiso está en **un solo** estado. La suma por estado siempre es igual al total (sin contar `borrador`).

| Estado | Cuándo | Entra al cálculo | Puntaje |
| --- | --- | --- | --- |
| `borrador` | Falta fecha o responsable con cuenta | No, ni al total | — |
| `pendiente` | Fecha límite futura, sin avance | No, hasta que vence | — |
| `en_curso` | Fecha límite futura, con avance registrado | No, hasta que vence | — |
| `cumplido_a_tiempo` | Cerrado con evidencia en la fecha límite o antes | Sí | 100 |
| `cumplido_con_atraso` | Cerrado con evidencia después de la fecha límite | Sí | 50 (configurable) |
| `vencido` | Pasó la fecha límite sin cerrarse | Sí | 0 |
| `anulado` | Se decidió no hacerlo (con motivo y aprobación) | No | — |

Transiciones:

```
borrador → pendiente (al tener fecha y responsable con cuenta)
pendiente → en_curso (al registrar avance)
pendiente | en_curso → cumplido_a_tiempo (cierre con evidencia, fecha_cierre_real <= fecha_limite)
pendiente | en_curso → vencido (automático, al día siguiente de fecha_limite)
vencido → cumplido_con_atraso (cierre con evidencia)
pendiente | en_curso | vencido → (reprogramado) → pendiente con fecha nueva
cualquiera excepto cumplidos → anulado (con motivo y aprobación)
```

- "Reprogramado" no es un estado: es un evento que cambia la fecha y queda en `Reprogramacion`.
- El paso a `vencido` lo hace un proceso diario (ver sección 10).
- Un compromiso `vencido` que se cierra antes del cierre de su quincena cuenta como `cumplido_con_atraso` en esa quincena. Si se cierra después, la quincena ya congelada no cambia (regla 9).

---

## 7. Reglas de negocio

1. **Fecha obligatoria.** Plazos de texto se convierten en fecha concreta al crear: "Esta semana" = viernes de esa semana; "Fin de mes" = último día hábil; "Lo antes posible" no se acepta.
2. **Responsable principal con nombre y cuenta.** Prohibidos "Encargados", "Todos", "Jefes de departamento". Si el acuerdo es para varios, se crea un compromiso por persona.
3. **Compartidos.** Máximo 2 responsables principales. El compromiso cuenta **entero** para cada uno (el ejemplo típico es Camila y Lisseth en GDE, que comparten fechas). Los apoyos no se miden.
4. **Evidencia obligatoria para cerrar.** Archivo, enlace o comentario verificable. Se guarda la `fecha_cierre_real` del momento del cierre (no editable por el responsable).
5. **No hay cumplido parcial.** Si falta una parte, se cierra lo hecho y se crea un compromiso nuevo por lo que falta, enlazado al anterior.
6. **Reprogramación.** Requiere motivo y aprobación de Luis o del Director (de una jefatura, el Director). La primera no castiga; desde la segunda, al cerrarse cuenta como `cumplido_con_atraso` aunque se cumpla en la nueva fecha (configurable: `max_reprogramaciones_sin_castigo`).
7. **Bloqueado por.** Si el incumplimiento depende de otra persona, el responsable marca `bloqueado_por` con motivo. Luis lo valida. Validado, el compromiso sale del cálculo del responsable y se crea (o se asocia) un compromiso a cargo de quien bloqueó, que sí cuenta.
8. **Una sola fuente.** Cada compromiso existe una vez aunque se mencione en varias reuniones. Al crear, el sistema advierte posibles duplicados (texto similar, mismo responsable, fechas cercanas).
9. **Solo cuenta lo que vence en la quincena, y una sola vez.** Un compromiso entra únicamente al cálculo de la quincena de su `fecha_limite`. Si se cierra con atraso antes del cierre de esa quincena, cuenta como `cumplido_con_atraso` (50). Si sigue abierto al cerrar la quincena, queda congelado como `vencido` (0) en esa quincena; cerrarlo después no altera el resultado congelado ni vuelve a contar en la quincena siguiente, pero el estado del compromiso sí pasa a `cumplido_con_atraso` para el registro (ver caso T07). Si se reprograma antes de vencer, pasa a la quincena de la fecha nueva.
10. **Cuadratura.** En toda vista: `total = pendiente + en_curso + cumplido_a_tiempo + cumplido_con_atraso + vencido + anulado`. Si no cuadra, se muestra error y no se publica el tablero.

---

## 8. Cálculo del porcentaje

### 8.1 Componente Compromisos

Para la persona P y la quincena Q:

```
C = compromisos de P (como responsable principal) con fecha_limite dentro de Q,
    excluidos borrador, anulado, bloqueados validados,
    y que al cierre de Q estén en: cumplido_a_tiempo, cumplido_con_atraso o vencido.
    (Los pendientes/en curso con fecha futura no entran.)

pct_compromisos = Σ puntaje(c) / |C|
puntaje: a tiempo 100 · con atraso 50 · vencido 0
Si |C| = 0 → componente "sin datos" (ver 8.4).
```

Nota: un compromiso con fecha dentro de Q que sigue abierto al cierre de Q ya está `vencido` y entra con 0.

### 8.2 Componente Funciones

```
F = funciones vigentes de P con período que coincide con Q
logro(f) = min(cantidad_realizada / meta_cantidad, 1) * 100
pct_funciones = promedio de logro(f) en F
Funciones mensuales: se evalúan en la segunda quincena del mes (la primera queda "sin datos" para esa función).
Si |F| = 0 → "sin datos".
```

### 8.3 Componente Equipo

```
E = integrantes activos del equipo de P
pct_persona(e) = promedio de los componentes disponibles de e (compromisos y puntualidad)
puntualidad(e) = días con llegada a tiempo / días trabajados en Q * 100   (fuente: asistencia GDE)
pct_equipo = promedio de pct_persona(e) en E
Si |E| = 0 → "sin datos".
```

### 8.4 Total y componentes sin datos

```
pesos por defecto: compromisos 0,50 · funciones 0,30 · equipo 0,20
Si un componente está "sin datos", su peso se reparte proporcionalmente entre los disponibles.
pct_total = Σ (peso_normalizado_i * pct_i)
Si los tres están "sin datos" → la persona aparece "sin medición" en la quincena (no 0, no 100).
Redondeo: se calcula con decimales y se muestra entero (redondeo a la unidad más cercana).
```

Ejemplo sin equipo: pesos 0,50 y 0,30 → normalizados 0,625 y 0,375.

### 8.5 Semáforo

| Color | Rango |
| --- | --- |
| Verde | ≥ 90 |
| Amarillo | 70 a 89,99 |
| Rojo | < 70 |

Todos los valores (pesos, puntajes, umbrales) están en `data/configuracion.json` y son editables por el administrador con aprobación del Director. El cambio aplica desde la quincena siguiente y queda en bitácora.

### 8.6 Trimestre (insumo para evaluación y bono)

```
pct_trimestre = promedio de pct_total de las quincenas cerradas del trimestre con medición
```

---

## 9. Tablero quincenal

Vista principal (la que se proyecta en la reunión):

1. **Encabezado:** quincena (ej. "1–15 de enero de 2027"), estado (abierta o cerrada), fecha del último cálculo.
2. **Tarjetas por jefatura:** nombre, área, % total grande, color del semáforo, flecha y diferencia con la quincena anterior, cantidad de compromisos vencidos.
3. **Barra de cuadratura** (pequeña, visible): total de compromisos de la quincena = suma por estado. Si no cuadra, alerta.

Detalle de una jefatura (clic en la tarjeta):

- Los tres componentes con su % y peso.
- Lista de compromisos que vencían en la quincena, con estado, fecha límite, fecha real de cierre, evidencia y reprogramaciones.
- **Primero lo que falló**: vencidos y con atraso arriba, con motivo.
- Funciones: meta vs. realizado.
- Equipo: cada integrante con su % y puntualidad.
- Bloqueos: compromisos marcados "bloqueado por" y a quién apuntan.

Otras vistas:

- **Mi trabajo:** para cada persona, sus compromisos ordenados por fecha (vencidos, esta semana, próximas, más adelante).
- **Histórico:** línea por quincena del % de cada jefatura.
- **Próximos vencimientos:** todo lo que vence en los próximos 7 días, por responsable.
- **Exportar:** PDF del tablero y del detalle, y planilla de compromisos.

Diseño: legible al proyectar (números grandes), pocas cifras en la vista principal, resumen arriba y detalle abajo. Estilo sobrio y estructurado, sin adornos.

---

## 10. Procesos automáticos

| Proceso | Frecuencia | Qué hace |
| --- | --- | --- |
| Marcar vencidos | Diario, 00:05 | `pendiente`/`en_curso` con `fecha_limite < hoy` pasan a `vencido` |
| Recalcular quincena abierta | Diario y al cambiar un compromiso | Recalcula los % provisionales |
| Recordatorios | Diario, 08:00 | Aviso al responsable: vence hoy, vence en 2 días, venció ayer |
| Cierre de quincena | Día 16 y día 1, 09:00 (o manual por Luis) | Congela resultados de la quincena anterior |
| Verificación de cuadratura | En cada cálculo | Si no cuadra, bloquea la publicación y avisa a Luis |

---

## 11. API (referencial)

Adaptar a la convención del repositorio. En SIGSO se usa un patrón tipo `api('accion', payload)`; en otro stack pueden ser endpoints REST.

| Acción | Entrada | Salida |
| --- | --- | --- |
| `listarCompromisos` | filtros: persona, estado, rango de fechas, quincena | lista + conteo por estado (cuadrado) |
| `crearCompromiso` | texto, responsables, apoyos, fecha_limite, origen | compromiso (o error si falta fecha/responsable) |
| `actualizarCompromiso` | id, campos | compromiso |
| `registrarAvance` | id, comentario | compromiso en `en_curso` |
| `cerrarCompromiso` | id, evidencia | compromiso cumplido (a tiempo o con atraso, lo decide el sistema) |
| `solicitarReprogramacion` | id, fecha_nueva, motivo | solicitud |
| `aprobarReprogramacion` | solicitud_id | compromiso con fecha nueva |
| `marcarBloqueado` | id, bloqueado_por_id, motivo | compromiso |
| `validarBloqueo` | id | compromiso + compromiso del que bloqueó |
| `anularCompromiso` | id, motivo | compromiso anulado |
| `listarFunciones` / `guardarFuncion` | cargo o persona | catálogo |
| `registrarFuncion` | funcion_id, periodo_id, cantidad, evidencia | registro |
| `calcularPeriodo` | periodo_id | resultados provisionales |
| `cerrarPeriodo` | periodo_id | resultados congelados |
| `tablero` | periodo_id | tarjetas + cuadratura |
| `detalleJefatura` | periodo_id, persona_id | componentes + listas |
| `importarCompromisos` | JSON (formato de `data/compromisos_abiertos.json`) | resumen: creados, rechazados (con motivo), posibles duplicados |
| `exportar` | periodo_id, formato | archivo |

---

## 12. Integraciones

| Fuente | Uso | Estado |
| --- | --- | --- |
| Asistencia de GDE | Puntualidad del componente de equipo | Por definir conexión |
| Reporte de salida a terreno (ADM GDE, vía API) | Funciones de terreno y visitas de Hernán y del equipo de terreno | Compromiso abierto: llevar el reporte a ADM GDE |
| Minutas de SIGSO | Importación única de compromisos abiertos | Usar `data/compromisos_abiertos.json`; el módulo de minutas se da de baja |
| Correo / WhatsApp | Recordatorios | Opcional |

---

## 13. Criterios de aceptación

1. En ninguna vista la suma de estados difiere del total.
2. No se puede publicar un compromiso sin fecha o sin responsable con cuenta.
3. Un compromiso compartido por dos responsables cuenta entero para cada uno.
4. Cerrar sin evidencia no es posible.
5. El sistema decide si es a tiempo o con atraso comparando `fecha_cierre_real` con `fecha_limite`.
6. La reprogramación sin aprobación no cambia la fecha.
7. Un bloqueo validado saca el compromiso del cálculo del responsable y crea o asocia uno al que bloqueó.
8. Los componentes sin datos reparten su peso, y una persona sin ningún dato aparece "sin medición".
9. Al cerrar la quincena, los resultados quedan congelados y reproducibles con `detalle_json`.
10. Todos los casos de `tests/casos_prueba.json` dan el resultado esperado.
11. La importación de `data/compromisos_abiertos.json` crea 44 compromisos: 29 publicados como `pendiente` y 15 como `borrador` (sin fecha), rechaza 0 y la cuadratura cuadra.

---

## 14. Etapas de desarrollo

| Etapa | Fecha objetivo | Entregable |
| --- | --- | --- |
| 1. Base | Diciembre 2026 | Personas, compromisos, estados, reglas 1 a 10, importación, proceso de vencidos, componente compromisos, tablero simple, Mi trabajo |
| 2. Funciones | Enero 2027 | Catálogo de funciones aprobado por el Director, registro de funciones, componente funciones |
| 3. Equipo | Febrero 2027 | Equipos, conexión con asistencia de GDE, componente equipo |
| 4. Evaluación | Marzo 2027 | Cierre de quincenas, histórico, promedio trimestral, exportaciones |

---

## 15. Decisiones pendientes del Director

| Decisión | Propuesta |
| --- | --- |
| Pesos | Compromisos 50%, funciones 30%, equipo 20% |
| Puntaje "con atraso" | 50 |
| Semáforo | Verde ≥ 90, amarillo 70–89, rojo < 70 |
| Aprobación de reprogramaciones y evidencias | Luis; el Director en discrepancias y para jefaturas |
| Puntualidad en el componente equipo | Sí, con asistencia de GDE |
| Reprogramaciones sin castigo | 1 |
| Relación con bono 2027 | Promedio trimestral como insumo |
| Período | Quincenal, congelado al cierre |

---

## 16. Glosario breve

Ver `contexto/glosario.md`. Términos clave: **jefatura** (persona con gente a cargo y funciones medidas), **compromiso** (tarea puntual con fecha), **función** (tarea recurrente del cargo con meta), **quincena** (período de medición), **cuadratura** (suma de estados = total).
