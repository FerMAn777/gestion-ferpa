# Avisos de transferencias → Telegram → Bandeja

Objetivo: que ningún movimiento de la cuenta se quede sin registrar.

## Flujo
1. **Cada hora** una tarea programada de Claude lee en el correo del banco (conector Gmail, conectado a la cuenta donde llegan los avisos) los correos de transferencias nuevos: entradas y salidas.
2. Por cada transferencia envía un mensaje al **grupo de Telegram "FERPA Movimientos"** (Fermín Hijo, Fermín Padre y el bot):
   `💸 ENTRADA $450.000 — de LEWIS ... — 15 dic 10:32. ¿Qué fue? Responde a este mensaje.`
   y marca el correo con la etiqueta `FERPA/avisado` para no repetirlo.
3. Fermín Hijo o Fermín Padre **responden al mensaje** del bot con lo que fue, en palabras normales:
   - "abono PED-264", "abono Lewis Juncal"
   - "tela Facol", "gasolina", "pago Angie jornada", "encomienda"
   - "abono socio padre", "traslado padre>cuenta"
4. En la siguiente pasada la tarea lee las respuestas (`getUpdates`) y escribe una fila en la pestaña **Bandeja** del Google Sheet `1ZGR-c_N2MKyFdOCAXVHXz60dA4lY5fgLdxU4N0R56d8` (tipo abono/gasto/ingreso/traslado, valor, fecha, categoría, caja, nota con quién respondió). La app gestion-ferpa la importa sola a Movimientos.
5. El bot confirma en el grupo: `✅ Registrado: Abono $450.000 a PED-243 (Lewis Juncal)`. Si la respuesta no es clara, pregunta de nuevo y no registra nada.

Las transferencias sin respuesta se recuerdan una vez al día (resumen de pendientes).

## Lo que debe configurar Fermín (una sola vez)
1. **Gmail**: en claude.ai → Configuración → Conectores → Gmail, volver a conectar eligiendo la cuenta donde llegan los correos del banco.
2. **Bot de Telegram**: en Telegram, hablar con @BotFather → `/newbot` → nombre "FERPA Movimientos" → copiar el token. No pegarlo en el chat.
3. **Token en el entorno**: en Claude Code, menú del entorno (barra de título) → entorno **gestion-ferpa** → Editar → Variables de entorno → `TELEGRAM_BOT_TOKEN` = el token.
4. **Grupo**: crear un grupo de Telegram con Fermín Hijo, Fermín Padre y el bot, y escribir `/start` en el grupo.
5. Abrir una sesión nueva de Claude Code en el entorno gestion-ferpa para que tome el token y crear ahí la tarea programada.

## Notas técnicas
- Entorno: `gestion-ferpa` (permite `api.telegram.org`). El token de Telegram va en la URL, por eso es variable de entorno y no "network secret".
- Estado entre pasadas: guardar en la pestaña Bandeja (columna Nota con `tg:<message_id>`) y el `offset` de getUpdates en la pestaña Config o en una pestaña `Telegram`.
- Nunca registrar un movimiento sin respuesta de Fermín Hijo o Fermín Padre.
