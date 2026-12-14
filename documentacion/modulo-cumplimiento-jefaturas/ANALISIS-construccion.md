# Análisis para construir el módulo de % de cumplimiento de jefaturas

14-12-2026 · Revisión del paquete (`paquete/`: SPEC 1.0, data, tests, contexto) contra la transcripción completa de la reunión Director–Luis del 14-12 (2 h 21 min), la lista por persona («reunión 14 de diciembre»), la nota manuscrita y el código de SIGSO (`origin/main`).

## 0. Veredicto

El paquete es sólido y **sus cifras cuadran**:

- 44 compromisos = 29 con fecha (`pendiente`) + 15 sin fecha (`borrador`). Ninguno tiene un estado que no calce con su fecha, ni más de 2 responsables principales.
- Diagnóstico de las minutas: 16+3+2+10+7 = 38 · 4+0+0+7+3 = 14 · 0+1+0+4+6 = 11 → 63 compromisos, 21 sin fecha (10+7+4).
- Casos de prueba T01, T02, T13 y T14: la aritmética da lo esperado.
- Las fechas concretas no caen en fin de semana. La del 24-12 respeta el feriado de Navidad.

Pero si se construye tal cual, **habrá números que no cuadran o que miden mal**. Abajo está todo, agrupado en:
**A.** cuadratura · **B.** reglas que se contradicen · **C.** datos que no calzan con las actas · **D.** lo que le falta al SPEC · **E.** decisiones que hay que llevar al Director · **F.** cómo construirlo en SIGSO.

---

## A. Cuadratura: hay que definir dos unidades

### A1. Compromisos únicos ≠ asignaciones

| | Únicos | Asignaciones (cuenta cada responsable) | Compartidos |
| --- | --- | --- | --- |
| Total importado | 44 | 66 | 22 |
| Publicados (con fecha) | 29 | 42 | 13 |

Por la regla 3, un compromiso compartido cuenta entero para cada responsable. Si se suman las tarjetas de las jefaturas da 42, mientras que la barra de cuadratura global da 29. **Ese es justo el tipo de diferencia que el Director va a notar.**

**Propuesta (regla nueva 10-bis):**

- La barra global cuenta **compromisos únicos**: `29 = pendiente + en_curso + …`.
- La tarjeta de cada persona cuenta **sus asignaciones**.
- En la barra se muestra siempre: «29 compromisos · 42 asignaciones (13 compartidos)».
- Nunca se suman las tarjetas para obtener el total.

### A2. Total publicado ≠ conjunto que entra al cálculo

Por persona y quincena, la vista tiene que cerrar así:

```
publicados de la quincena = en el cálculo + fuera del cálculo
fuera del cálculo = aún no vence (pendiente/en curso) + anulado + bloqueado validado
```

«Bloqueado validado» **no es un estado** (el compromiso sigue `vencido`, por ejemplo). Necesita una marca propia (`excluido_por_bloqueo`) que se muestre en la cuadratura. Si no, el total de la persona y el denominador de su % no se pueden reconciliar.

### A3. La causa del descuadre en Minutas es más amplia que la del SPEC

En `backend/logica/minutas.js` (`resumen_` y `estadoCompromiso_`):

- «Vencidos» es una **marca**, no un estado: `vencido = abierto && fecha < hoy`. Se cuenta además dentro de pendientes o en curso.
- «Sin fecha» también **se superpone** con pendiente y en curso (`estado !== HECHO && !fecha`).
- El backend sí calcula «pendientes», pero la pantalla no lo muestra.
- La fecha del compromiso **se reemplaza en silencio** por la fecha de la tarea en Mi trabajo. Si se reprogramaba la tarea, cambiaba el plazo de la minuta sin dejar rastro.

Consecuencia: los «faltan 7 / 3 / 6» del diagnóstico son el efecto neto. Los conteos reales por estado exclusivo no se pueden reconstruir desde las tarjetas.

**Para el módulo nuevo:** `vencido` debe ser un estado guardado, nunca una marca calculada encima de otro estado. La fecha solo cambia mediante una `Reprogramacion`.

### A4. El color del semáforo y el número mostrado deben coincidir

Hoy el semáforo usa decimales y el número se muestra redondeado: 89,6 aparecería como «90» en **amarillo**. **Propuesta:** el semáforo se aplica sobre el entero que se muestra. Así T13 quedaría: 89,99 → «90» verde. Hay que decidirlo y ajustar T13.

---

## B. Reglas que se contradicen o dejan un vacío (con propuesta)

1. **Regla 2 vs regla 3.** La regla 2 dice «para varios → uno por persona» y la 3 permite «hasta 2 compartidos». En CMP-0015 (uniformes) el acta se lo asigna a Lisseth, Camila y Hernán por separado, pero el JSON dejó a Lisseth como *apoyo*, así que sale de su medición.
   **Propuesta:** compartido (2 principales) solo cuando el entregable es uno y conjunto (Camila+Lisseth en GDE). Si cada uno debe traer algo, se crea uno por persona.

2. **Reprogramar un `vencido` vs «cuenta una sola vez» (regla 9).** La transición `vencido → pendiente con fecha nueva` permite borrar el 0 si la quincena no ha cerrado, o contarlo dos veces si ya cerró.
   **Propuesta:** la reprogramación se pide **antes** de la fecha límite. Después de vencer, solo la aprueba el Director y el cierre cuenta como `cumplido_con_atraso`. Si la quincena original ya está congelada, la fecha nueva no vuelve a contar.
   Además, que la primera reprogramación sea gratis permite pedirla el último día. Conviene exigir una anticipación mínima configurable (p. ej. 1 día hábil).

3. **Bloqueo por alguien del propio equipo.** T09 lo muestra: Lisseth culpa a Vanessa, que es de **su** equipo. El 0 sale del componente Compromisos de Lisseth (peso 50 %, entero) y entra a su componente Equipo (peso 20 %, dividido por el número de integrantes). **Culpar al equipo reduce el castigo**, al revés de lo que pidió el Director («el equipo suma a la jefatura», «sin excusas»).
   **Propuesta:** un bloqueo solo se valida si quien bloquea es de otra jefatura o área. Si es del propio equipo, el compromiso sigue contando para la jefatura (y también para el integrante).

4. **Conflicto de interés del administrador.** Luis se mide como jefatura (P02) y además valida evidencias, aprueba reprogramaciones, valida bloqueos y cierra quincenas. Es quien tiene más compromisos publicados (10, igual que Camila).
   **Propuesta:** todo lo que es de Luis lo valida el Director, y en la bitácora queda quién validó.

5. **Momento del corte de la quincena.** El SPEC dice «cierre día 16 y día 1 a las 09:00, o manual por Luis». Si Luis cierra el 18, hay 3 días más de margen y T07/T08 dejan de ser deterministas.
   **Propuesta:** el corte es fijo, a las 23:59:59 (hora de Chile) del último día de la quincena. El proceso del día 16 o 1 solo congela lo que había a esa hora.

6. **Evidencia «validada por Luis» sin un estado para eso.** No está definido qué fecha de cierre queda si la evidencia se rechaza.
   **Propuesta:** `fecha_cierre_real` = momento del envío. Luis puede objetar hasta el corte de la quincena. Una objeción reabre el compromiso al estado anterior y borra la fecha. Una objeción después del corte se registra como ajuste auditado.

7. **Frecuencia «semestral» y doble conteo.** El catálogo borrador trae «Demos nuevas de GI · semestral · meta 4», pero la entidad Función solo admite semanal, quincenal o mensual. Además, esas mismas demos ya son el compromiso CMP-0028, con lo que se cuentan dos veces (regla 8).
   **Propuesta:** o es compromiso o es función, no ambas.

8. **Metas semanales dentro de una quincena.** Una quincena no tiene un número fijo de semanas, y hay feriados. Por ejemplo, la reunión de los viernes a las 12:00:
   - 16–31 dic: viernes 18 y 25 (Navidad) → 1 ocurrencia.
   - 1–15 ene 2027: viernes 1 (feriado), 8 y 15 → 2 ocurrencias.

   **Propuesta:** meta de la quincena = número de ocurrencias hábiles, usando `CONFIG_FERIADOS`, que ya existe en SIGSO. «Todas las jefaturas» se expande en una función por persona. Leo va a la reunión «al menos cada 15 días» (notas del 10-12), así que su meta es otra.

9. **Funciones mensuales solo en la 2.ª quincena.** El peso de Funciones aparece y desaparece cada quincena, así que el % de una misma persona cambia de base cada 15 días.
   **Propuesta:** prorratear (meta/2 por quincena) o medir el avance acumulado del mes. Como mínimo, mostrarlo explícitamente.

10. **Falta la puntualidad de la propia jefatura.** El Director dijo que el primer punto de las bonificaciones será la **puntualidad**, y se quejó de gente que llega tarde. La fórmula solo mide la puntualidad del equipo.
    **Propuesta:** la puntualidad propia como función automática para todas las jefaturas, con la misma fuente que la del equipo.

11. **Regla 1, «Esta semana = viernes».** No cubre feriados (la semana del 21-12). **Propuesta:** «último día hábil de la semana».

12. **Equipo directo o en cascada.** Vanessa (integrante) tiene a Anaís a cargo. No está claro si Anaís cuenta para Lisseth.
    **Propuesta:** solo el equipo directo. Quien tenga gente a cargo pasa a ser jefatura, como dijo el Director: «todos los que tengan gente».

13. **La fórmula cambia por etapas.** Dic = solo compromisos · ene = + funciones · feb = + equipo. El % de diciembre no es comparable con el de marzo, y el trimestre 1 de 2027 (base del bono) mezclaría tres fórmulas distintas.
    **Propuesta:** el T1-2027 es marcha blanca sin efecto en el bono, o el promedio trimestral solo considera quincenas con los tres componentes activos.

14. **Pocos datos = % extremo.** Después del 15-01 casi no quedan compromisos con fecha (uno el 29-01, otro en marzo y otro en junio). Un solo compromiso deja a una persona en 100 o en 0.
    **Propuesta:** mostrar siempre «n = cantidad» junto al %, y fijar un mínimo para que el componente cuente (configurable).

15. **Promedio trimestral sin ponderar.** Una quincena con 1 compromiso pesa lo mismo que una con 10. Hay que decidir si se promedia simple (como dice el SPEC) o ponderado por cantidad.

---

## C. Datos del paquete que no calzan con las actas

### C1. Diferencias con la lista por persona

| Compromiso | Actas del 14-12 | `compromisos_abiertos.json` | Qué hacer |
| --- | --- | --- | --- |
| CMP-0012 y 0013 (calendario y capacitaciones de Constanza en GDE) | Camila: **03-01-2027**. Lisseth: «18/12/**2027**» (error de año) | 18-12-2026 para ambas | Se puede defender: en la transcripción el Director adelanta todo («Constanza pasa mañana», «el 18 se mete gente»). **Confirmar con ellas el 15-12** |
| CMP-0023 (revisar módulo de asistencia) | Solo Lisseth («todavía no está especializado a quién le corresponde») | Lisseth **+ Camila** | Decidir si Camila sale |
| CMP-0015 (uniformes) | Lisseth, Camila y Hernán, cada uno | Hernán + Camila; Lisseth y Luis como apoyo | Ver B1 |
| CMP-0037 | Hernán: «registrar de quién viene cada cliente». Director: «que Comercial tenga clientes activos y obras de RLD sin preguntarle a nadie» | Fusionados en uno | Son dos entregables distintos: separar |

### C2. Compromisos que las propias notas mandan crear y que **no están entre los 44**

- Hernán: confirmar su meta anual 2027 completa (acta, Hernán #9; nota de CMP-0029).
- Hernán: recursos para su departamento (acta, Hernán #11; nota de CMP-0036).
- Valentina: proyectos y metas 2027 en dinero (nota de CMP-0029).
- Luis: fijar sus vacaciones 2027 (nota de CMP-0014).
- CMP-0044 dividido en dos: cambiar contraseñas (ya) y plan de protección de datos (marzo).

Si se crean, el total deja de ser 44 y fallan el criterio 11 y T15. **Recomendación:** corregir el JSON y los tests **antes** de importar, para que la carga inicial sea una sola fuente. No conviene importar 44 y parchar después.

### C3. Temas que se hablaron el 14-12 y no quedaron en ningún lado (confirmar si son compromisos)

- **Calendario de Cimbra:** cuántas horas van las prevencionistas y cuándo quedan libres (lo pidió el Director, min 37–38).
- **Capacitación completa de María** («¿cuánto tiempo vengo diciendo que capaciten a la María?»).
- **Patente** (Luis preguntó si se pudo tramitar: «No, todavía no»).
- **Uso de la oficina de Hernán.**
- **Redes con fechas de grabación y publicación de las actividades diarias** (capacitaciones, visitas). CMP-0040 lo cubre solo en parte.
- **Antes de vacaciones, dejar los compromisos cumplidos o delegados** (lo recalcó el Director). Esto no es un compromiso: es una **regla del módulo** (ver D1).

### C4. Personas (`personas.json`)

- Los «por confirmar» ya existen en SIGSO: **Valentina Caballero**, **Bárbara Álvarez Sánchez**, **Leo = Leandro Estay**, y Constanza aparece como *Constanza Cárdenas* (verificar).
- **Valentina y Bárbara tienen el MISMO RUT en `SGC_PERSONAS`** (hallazgo pendiente desde el 22-09). El Directorio de Personas deduplica por RUT, así que si el módulo identifica por directorio va a confundirlas. **Hay que corregirlo antes de cargar.**
- Rogelio Álvarez está duplicado en el directorio (su cuenta y su ficha SGC no comparten correo ni RUT).
- **El Director es responsable principal** en CMP-0005 y CMP-0009, pero no es jefatura ni tiene tarjeta: esos dos entran a la barra global sin aparecer en ninguna tarjeta. Decidir si se mide al Director o si esos compromisos pasan a Luis.
- **Bárbara (CMP-0019):** si no tiene cuenta, por la regla 2 ese compromiso queda en `borrador` y la carga da 28/16, no 29/16 como pide el criterio 11. Además, es justo el caso del «cumplido parcial» del diagnóstico.
- Bárbara, Marisol y María tienen `jefatura_id: null`: su incumplimiento no le afecta a nadie. Hay que asignarles jefatura.
- Falta Francisca Feliú, que se nombra en la reunión (videos de inducción).
- `empresa` usa «Grupo HomePymes / RLD», que no es ninguno de los valores del SPEC (HomePymes, RLD, Grupo).
- Carolina y Catalina pasan a Plataformas el 15-12, a mitad de quincena: hace falta una regla de a qué equipo cuentan (ver D5).

### C5. Cobertura del primer tablero

Responsable principal con compromisos publicados:

| Persona | Publicados | Borrador | 1–15 dic | 16–31 dic | Ene 2027 |
| --- | --- | --- | --- | --- | --- |
| Lisseth | 11 | 7 | 2 | 7 | 2 |
| Camila | 10 | 7 | 2 | 6 | 2 |
| Luis | 10 | 3 | 4 | 5 | — |
| Hernán | 8 | 3 | 2 | 4 | 1 |
| Director | 2 | 0 | 2 | — | — |
| Bárbara | 1 | 0 | — | 1 | — |
| **Valentina** | **0** | 2 | — | — | — |
| **Leo** | **0** | 2 | — | — | — |
| **Constanza** | **0** | 0 | — | — | — |

Además, las metas de casi todas las funciones están en `null`. Resultado: **3 de las 6 jefaturas que nombró el Director (Valentina, Leo, Constanza) aparecerían «sin medición»** en el primer tablero.
**Propuesta para el 15-12:** poner fecha a CMP-0040, 0042 y 0043 (Valentina y Leo) y darle a Constanza compromisos propios (hoy solo es apoyo).

### C6. La quincena actual vence antes de que exista el módulo

9 compromisos vencen entre el 14 y el 15-12: CMP-0001 a CMP-0009. Si se importan después del 15, el proceso diario los marca `vencido` de inmediato, aunque se hayan cumplido.
**Propuesta:**

- La primera quincena medida es el **16–31 dic 2026**, o el 1–15 ene 2027 si la etapa 1 no alcanza.
- En la carga inicial, Luis registra los cierres con su fecha real declarada y la evidencia. Es la única excepción a «fecha de cierre no editable», queda en bitácora y no se reabre.

---

## D. Lo que le falta al SPEC para que «esté todo considerado»

1. **Delegar o reasignar un compromiso** (vacaciones, salida de personas: Ignacio ya se fue y las practicantes pueden irse en marzo). Se hace con aprobación y queda el historial.
   Incluye **aviso de vacaciones**: al registrar vacaciones, el sistema muestra los compromisos abiertos que vencen en ese período y exige cerrarlos o delegarlos antes de irse (lo pidió el Director).

2. **Baja de Minutas sin duplicar.** En SIGSO, cada compromiso de minuta con cuenta y fecha **ya creó una tarea en Mi trabajo** (`MINUTA_COMPROMISOS.actividad_id`, origen `MINUTA`). Si se importa al módulo nuevo y esas tareas siguen vivas, el mismo compromiso existe dos veces (regla 8). Al importar hay que cerrar o vincular esas tareas, y dejar Minutas en solo lectura (no borrarlo, porque es el registro histórico).

3. **Choque de nombres:** SIGSO ya tiene una vista «Mi trabajo» (tareas). La vista «Mi trabajo» del SPEC debe integrarse ahí, o llamarse distinto, por ejemplo «Mis compromisos».

4. **Puntualidad: falta definirla, no solo conectarla.**
   - Hora de entrada de cada persona (las practicantes tienen otro horario).
   - Tolerancia.
   - Atrasos justificados.
   - Licencias y vacaciones fuera de «días trabajados».

   La integración con la asistencia de GDE está «por definir», así que la etapa 3 depende de algo que no existe.

5. **Cambio de jefatura a mitad de quincena:** el integrante cuenta para el equipo al que pertenecía el día del corte, o se prorratea. Hay que fijar una de las dos.

6. **Ajuste auditado después del congelamiento:** quién lo hace (solo el Director), cómo se ve en el tablero (marca «ajustado») y que nunca reescribe `detalle_json`.

7. **Visibilidad del detalle de una jefatura** durante la reunión: el SPEC deja claro el tablero (lo ven todos) y el detalle de un integrante (solo su jefatura, Luis y el Director), pero no el detalle de una jefatura.

8. **Zona horaria y «hoy»:** America/Santiago en todos los procesos. «Se compara por día» (T12) significa fecha local, no UTC. A las 21:00 en Chile ya es el día siguiente en UTC.

9. **Pruebas nuevas** (T17 en adelante):
   - únicos vs asignaciones (29/42);
   - bloqueo por alguien del propio equipo (no se valida);
   - reprogramación de un vencido y anticipación mínima;
   - corte fijo aunque el cierre se ejecute el 18;
   - viernes feriado en una meta semanal;
   - semáforo sobre el valor mostrado (89,6 → «90» verde);
   - reprogramación que cruza de quincena (la T05 actual queda dentro de la misma quincena, 16 → 23 dic, así que no prueba el cambio).

---

## E. Para llevar al Director (reunión del 15-12)

Además de las 8 decisiones de la sección 15 del SPEC:

1. ¿El Director se mide? (CMP-0005 y 0009).
2. ¿El bloqueo por alguien del propio equipo traslada el atraso? (propuesta: no).
3. ¿La puntualidad de la propia jefatura cuenta? (propuesta: sí, como función).
4. ¿El primer trimestre de 2027 cuenta para el bono si la fórmula se completa recién en marzo? (propuesta: marcha blanca).
5. ¿Desde qué quincena se mide? (propuesta: 16–31 dic, o 1–15 ene).
6. ¿Quién valida lo de Luis? (propuesta: el Director).
7. Fechas que faltan: Valentina (0040), Leo (0042, «urgente»), Luis+Leo (0043), y los 15 borradores.
8. Confirmar las fechas de Camila (03-01 vs 18-12), si Camila está en CMP-0023 y los temas de C3.
9. Jefatura de Bárbara, Marisol, María y Francisca; ¿Vanessa pasa a ser jefatura de Anaís?

---

## F. Cómo construirlo en SIGSO (stack Node + SQLite, patrón `api('accion')`)

Lo que **ya existe y conviene reutilizar**, en vez de crearlo de nuevo:

| Necesidad del SPEC | En SIGSO |
| --- | --- |
| Persona, cuenta | `DIRECTORIO_PERSONAS` + `CUENTAS_PORTAL` (corregir antes el RUT duplicado) |
| Jefatura y equipo | `JEFATURAS` (jefe → subordinado) + miembros de departamentos (`jefatura.js`, `obtenerEquipoJefe_`) |
| Días hábiles y feriados | `CONFIG_FERIADOS` (`cumplimiento.obtenerFeriados`) |
| Recordatorios | notificaciones / correo (Resend) que ya usa SIGSO |
| PDF del tablero | motor PDF Chromium (`pdfChromium.js`) |
| Bitácora | patrón de historial existente (bitácora por tabla) |

**Tablas nuevas:** `CMP_COMPROMISOS` · `CMP_RESPONSABLES` (una fila por asignación, así la cuadratura únicos/asignaciones sale directa) · `CMP_REPROGRAMACIONES` · `CMP_EVIDENCIAS` · `CMP_FUNCIONES` · `CMP_REGISTROS_FUNCION` · `CMP_PERIODOS` · `CMP_RESULTADOS` (congelado) · `CMP_CONFIG` · `CMP_BITACORA`.

**Orden de la etapa 1:**

1. Motor de cálculo puro, sin base de datos, con T01–T16 y las nuevas.
2. Estados y procesos (vencidos, corte fijo).
3. Importación (JSON corregido + cierre de las tareas de Minutas).
4. Tablero con cuadratura doble.
5. «Mis compromisos».

**Antes de escribir código, lo que bloquea:** las decisiones de la sección E (al menos 2, 5 y 6), la corrección del JSON y de los tests (sección C2) y el RUT duplicado.
