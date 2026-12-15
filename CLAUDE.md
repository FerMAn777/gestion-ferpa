# FERPA Ropa Deportiva — contexto para Claude Code

Responder SIEMPRE en español. El usuario es **Fermín (Fermín Hijo)**; su papá, **Fermín Padre**, corta la tela y a veces crea tarjetas en Notion (los datos del pedido quedan en los comentarios de la tarjeta).
FERPA confecciona uniformes deportivos sublimados (fútbol, pádel, petos, camibusos, dotaciones) en Colombia.

## Sistemas y dónde vive cada cosa

| Sistema | Qué es | Cómo se accede |
|---|---|---|
| **Producción FERPA** (artefacto) | App de producción: pedidos, moldes, telas, tallas, plan de días hábiles, hoja de corte diaria | https://claude.ai/artifact/NFU24jVVkCPupEFLWXsXNS · slug `ac14f9ac-9d97-4cd8-855a-02a458f1d2a3` · datos con `db_get`/`db_list`/`db_write` (colecciones `pedidos/<id>` y `config/ajustes`) |
| **Notion → tablero "Ordenes"** | Estado de cada orden (casillas por fase) | data source `collection://29626f58-9bea-8025-b291-000bff8165e8` (dentro de "Estado de Ordenes") |
| **App gestion-ferpa** (este repo, `index.html`) | Panel empresarial: Dashboard, Movimientos, Pedidos, Costos, Semanas, Socios, Fondo Empresa, Deudas, Clientes, Trabajadoras, Plotter, Catálogo | Datos en localStorage + Google Sheets `1ZGR-c_N2MKyFdOCAXVHXz60dA4lY5fgLdxU4N0R56d8` |
| Otras páginas de Notion | Registro de Pedidos, Registro de Ordenes Ferpa, Ingresos Egresos - Ferpa, guiones de reels | Buscar con Notion search |

Otros artefactos: "Cotizaciones FERPA" (`7af87d51-e17e-4479-851d-474c3b3c7536`), "Propuesta de cronograma de producción FERPA" (doc `6305abc3-…` y slides `215b1854-…`), "FERPA Redes Sociales — Plan de contenido Nov–Dic 2026" (doc `3d8d9ee6-…`), y los "Resumen de la mañana" diarios.

### Copia del código de Producción FERPA
`artefactos/produccion-ferpa/index.html` es una copia del artefacto publicado (versión `1794437227-ef8b`). Para cambiar la app: editar esta copia, publicarla con `publish_files` (slug arriba, `base_version` = versión viva según `get_artifact`) y hacer commit de la misma copia, para que repo y artefacto queden iguales. Los **datos** (pedidos) NO están en el repo: viven en la base de datos del artefacto; consultarlos siempre en vivo.

## Flujo de trabajo de pedidos

Usar la skill **`registrar-pedido-ferpa`** cuando llegue una lista de pedido (WhatsApp, foto, Excel). Resumen de sus reglas:
- Leer `config/ajustes` antes de asignar: moldes, telas, tallas, variantes y festivos vigentes.
- **Nunca adivinar molde, tela ni manga**: preguntar por cada tipo de prenda (todas las dudas en una sola tanda).
- Un "uniforme" = camiseta + pantaloneta (Pantaloneta Alejandría) salvo que digan otra cosa. Dama → Molde dama. Pádel → Teacher 10.001.
- Tallas normalizadas (XXL→2XL, XXXL→3XL). Avisar números de jugador repetidos. Comparar el total contado con el que dice el cliente.
- Tipo `normal` = 8 días hábiles; `rapido` (pequeño/adicional) = 5. Días hábiles = lunes a sábado sin festivos.
- Registrar en Producción FERPA (`pedidos/<id>`) y en Notion "Ordenes" (ícono ✅, título `PED-### · Cliente — Proyecto`, Estado "En proceso").
- Avances ("ya se cortó el PED-236"): marcar `hecho.<fase>` en la app y la casilla equivalente en Notion
  (diseno→`Diseño `, corte→`Corte Tela`, impresion→`Impresión`, estampado→`Sublimación`, confeccion→`Confección`; al entregar, Estado "Entregado").
- La hoja de corte diaria para Fermín Padre sale en la app, pestaña Corte → "Imagen o PDF para enviar".

### Mantener sincronizado
Cada cambio de un pedido se hace en **los dos lados** (Producción FERPA y Notion). Si se detecta que no coinciden (pedido en uno y no en otro, fases distintas), avisar a Fermín y proponer la corrección antes de escribir.

## Otras skills disponibles
- `prompt-camiseta-sublimacion`: prompt para ChatGPT a partir de la imagen de una camiseta (patrón plano por molde, vector CMYK para CorelDRAW).
- `prompt-logo-vector`: prompt para recrear/vectorizar/limpiar un logo o pasarlo a CMYK del plotter.

## Repo
- `index.html`: app gestion-ferpa (se sube por la web de GitHub con "Add files via upload").
- Rama de trabajo de Claude: la que indique la sesión; no crear PR sin que Fermín lo pida.

## Automatizaciones
- **Avisos de transferencias → Telegram → Bandeja**: ver `automatizaciones/avisos-transferencias.md`. Entorno de Claude Code: `gestion-ferpa` (permite api.telegram.org; token en `TELEGRAM_BOT_TOKEN`). Los movimientos se registran SIEMPRE por la pestaña **Bandeja** del Sheet (la app los importa sola), nunca escribiendo directo en Movimientos (esa pestaña es espejo de solo lectura).
