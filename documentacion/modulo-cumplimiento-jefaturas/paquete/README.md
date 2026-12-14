# Paquete: Módulo de % de cumplimiento de jefaturas

Paquete de contexto para desarrollar con Claude Code el módulo de **porcentaje de cumplimiento de jefaturas** del grupo HomePymes / RLD. Reemplaza al módulo de Minutas de SIGSO, que se dará de baja porque sus totales no cuadraban.

Fecha de corte de la información: **14-12-2026**.

## Cómo usarlo en Claude Code

1. Copia la carpeta completa dentro del repositorio donde se va a desarrollar (por ejemplo, `docs/modulo-cumplimiento/`).
2. Pídele a Claude Code que lea primero `SPEC.md` completo y después los archivos de `data/` y `tests/`.
3. Indícale el stack del repositorio. La especificación no impone tecnología: Claude Code debe adaptarla a la estructura que ya existe (por ejemplo, el patrón de API de SIGSO o de ADM GDE).
4. Pídele que implemente por etapas, en el orden de la sección 14 de `SPEC.md`, y que use `tests/casos_prueba.md` y `tests/casos_prueba.json` como pruebas de aceptación.

Mensaje sugerido para empezar:

> Lee `docs/modulo-cumplimiento/SPEC.md` completo, luego `data/` y `tests/`. Propón el modelo de datos y la estructura de archivos adaptados a este repositorio antes de escribir código. Implementa la etapa 1 y haz que pasen los casos de prueba de cálculo.

## Contenido

| Archivo | Qué contiene |
| --- | --- |
| `SPEC.md` | Especificación funcional y técnica completa: objetivo, diagnóstico del módulo de minutas, reglas, estados, fórmula, tablero, modelo de datos, API, permisos, integraciones, criterios de aceptación y etapas |
| `data/personas.json` | Personas, cargos, empresas y jefaturas (estructura inicial; los equipos marcados "por confirmar" deben validarse) |
| `data/compromisos_abiertos.json` | Los 44 compromisos abiertos al 14-12-2026, ya depurados: fecha ISO, responsables con nombre, origen |
| `data/funciones_por_cargo_borrador.json` | Borrador del catálogo de funciones recurrentes por jefatura, armado con lo dicho en reuniones. Lo debe aprobar el Director |
| `data/diagnostico_minutas.json` | Cifras reales de las tres minutas de SIGSO que muestran por qué los totales no cuadraban |
| `data/configuracion.json` | Parámetros del cálculo (pesos, puntajes, semáforo, período). Todos editables |
| `tests/casos_prueba.md` | Casos de prueba explicados, con el resultado esperado |
| `tests/casos_prueba.json` | Los mismos casos en formato de máquina |
| `contexto/reuniones.md` | Resumen de las reuniones del 01, 02, 04, 07, 11 y 14 de diciembre que dan origen a los requisitos |
| `contexto/glosario.md` | Empresas, plataformas, siglas y nombres usados |

## Pendiente de confirmar antes de producción

- Pesos, puntajes y semáforo (`data/configuracion.json`): son propuestas; los aprueba el Director.
- Catálogo de funciones con metas por cargo (`data/funciones_por_cargo_borrador.json`).
- Integrantes de cada equipo (`data/personas.json`, campos `"por_confirmar": true`).
