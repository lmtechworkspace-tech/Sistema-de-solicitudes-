# Casos de prueba — Módulo de % de cumplimiento

Configuración usada: pesos 50/30/20, puntajes 100/50/0, semáforo verde ≥ 90 y amarillo ≥ 70. Los mismos casos están en `casos_prueba.json`.

## T01 · Cálculo completo (ejemplo Lisseth, quincena 1–15 de diciembre hipotética)

**Entrada:** `{"compromisos_vencidos_en_quincena": {"a_tiempo": 7, "con_atraso": 1, "vencido": 1}, "funciones": [{"meta": 1, "realizado": 1}, {"meta": 1, "realizado": 1}, {"meta": 1, "realizado": 1}, {"meta": 1, "realizado": 0}], "equipo": [90, 70]}`

**Esperado:** `{"pct_compromisos": 83.33, "pct_funciones": 75.0, "pct_equipo": 80.0, "pct_total": 80.17, "pct_total_mostrado": 80, "semaforo": "amarillo"}`

**Por qué:** (7×100+50+0)/9=83,33; funciones 3/4=75; equipo (90+70)/2=80; 0,5×83,33+0,3×75+0,2×80=80,17

## T02 · Jefatura sin equipo: el peso del equipo se reparte

**Entrada:** `{"pct_compromisos": 83.33, "pct_funciones": 75, "equipo": null}`

**Esperado:** `{"pesos_normalizados": {"compromisos": 0.625, "funciones": 0.375}, "pct_total": 80.21, "pct_total_mostrado": 80, "semaforo": "amarillo"}`

**Por qué:** 0,625×83,33+0,375×75=80,21

## T03 · Sin ningún dato en la quincena

**Entrada:** `{"compromisos": [], "funciones": [], "equipo": []}`

**Esperado:** `{"pct_total": null, "mostrar": "sin medición"}`

**Por qué:** No se muestra 0 ni 100

## T04 · Compromiso compartido cuenta entero para cada responsable

**Entrada:** `{"compromiso": {"responsables_principales": ["Camila Peña", "Lisseth Vílchez"], "estado_final": "cumplido_a_tiempo"}}`

**Esperado:** `{"Camila": {"compromisos_en_calculo": 1, "pct_compromisos": 100}, "Lisseth": {"compromisos_en_calculo": 1, "pct_compromisos": 100}}`

**Por qué:** Regla 3

## T05 · Primera reprogramación aprobada no castiga

**Entrada:** `{"fecha_limite": "2026-12-16", "reprogramado_a": "2026-12-23", "cierre_real": "2026-12-22", "reprogramaciones": 1}`

**Esperado:** `{"estado": "cumplido_a_tiempo", "puntaje": 100, "quincena_que_cuenta": "2026-12-16 al 2026-12-31"}`

**Por qué:** Pasa a la quincena de la fecha nueva

## T06 · Segunda reprogramación: se cierra como con atraso

**Entrada:** `{"reprogramaciones": 2, "cierre_real_antes_de_fecha_nueva": true}`

**Esperado:** `{"estado": "cumplido_con_atraso", "puntaje": 50}`

**Por qué:** max_reprogramaciones_sin_castigo = 1

## T07 · Vencido al cierre de la quincena y cerrado después

**Entrada:** `{"fecha_limite": "2026-12-15", "cierre_quincena": "2026-12-16", "cierre_real": "2026-12-20"}`

**Esperado:** `{"quincena_1_15_dic": {"estado_congelado": "vencido", "puntaje": 0}, "quincena_16_31_dic": {"cuenta": false}, "estado_actual_del_compromiso": "cumplido_con_atraso"}`

**Por qué:** Regla 9: cuenta una sola vez; lo congelado no cambia

## T08 · Vencido pero cerrado antes del cierre de su quincena

**Entrada:** `{"fecha_limite": "2026-12-10", "cierre_real": "2026-12-12", "cierre_quincena": "2026-12-16"}`

**Esperado:** `{"estado": "cumplido_con_atraso", "puntaje": 50}`

**Por qué:** Regla 9

## T09 · Bloqueo validado traslada el atraso

**Entrada:** `{"responsable": "Lisseth Vílchez", "bloqueado_por": "Vanessa Sepúlveda", "validado": true, "estado_al_vencer": "vencido"}`

**Esperado:** `{"Lisseth": {"cuenta": false}, "Vanessa": {"compromiso_nuevo_o_asociado": true, "cuenta": true, "puntaje": 0}}`

**Por qué:** Regla 7

## T10 · Función con más de lo pedido se topa en 100

**Entrada:** `{"meta": 4, "realizado": 6}`

**Esperado:** `{"logro": 100}`

**Por qué:** min(6/4,1)×100

## T11 · Borrador no cuenta

**Entrada:** `{"compromiso": {"fecha_limite": null}}`

**Esperado:** `{"estado": "borrador", "cuenta_en_total": false, "cuenta_en_calculo": false}`

**Por qué:** Regla 1

## T12 · Cierre exactamente en la fecha límite

**Entrada:** `{"fecha_limite": "2026-12-18", "cierre_real": "2026-12-18T23:59"}`

**Esperado:** `{"estado": "cumplido_a_tiempo", "puntaje": 100}`

**Por qué:** Se compara por día

## T13 · Bordes del semáforo

**Entrada:** `{"valores": [90, 89.99, 70, 69.99]}`

**Esperado:** `{"semaforo": ["verde", "amarillo", "amarillo", "rojo"]}`

**Por qué:** Verde ≥ 90; amarillo ≥ 70; rojo < 70

## T14 · Cuadratura con los datos de MIN-2026-04

**Entrada:** `{"total": 11, "cumplidos": 0, "en_curso": 1, "vencidos": 0, "pendientes_fecha_futura": 6, "sin_fecha_borrador": 4}`

**Esperado:** `{"suma_estados_publicados": 7, "total_publicados": 7, "borradores_fuera_del_total": 4, "cuadra": true}`

**Por qué:** En el módulo nuevo los 4 sin fecha son borrador y quedan fuera; 0+1+0+6 = 7 publicados

## T15 · Importación de compromisos abiertos

**Entrada:** `{"archivo": "data/compromisos_abiertos.json"}`

**Esperado:** `{"total": 44, "publicados_pendiente": 29, "borradores_sin_fecha": 15, "rechazados": 0}`

**Por qué:** Los 15 sin fecha esperan fecha antes de publicarse

## T16 · Anulado no cuenta

**Entrada:** `{"estado": "anulado"}`

**Esperado:** `{"cuenta_en_calculo": false, "cuenta_en_total": true, "nota": "Aparece en la cuadratura como anulado"}`

**Por qué:** Sección 6
