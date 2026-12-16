# Bot de movimientos Nequi (Telegram + Claude)

Cada vez que entra o sale plata de la cuenta Nequi de FERPA, el bot escribe en el grupo de Telegram y pregunta **de qué fue**. Fermín o su papá le responden con **texto o nota de voz**, Claude lo entiende y el movimiento queda en la **Bandeja** de la app. La app lo registra la próxima vez que alguien la abra.

```
Notificación de Nequi en el celular ──► MacroDroid ──┐
Correo de Nequi (Bre-B, PSE, facturas) ──────────────┤
                                                     ▼
              Bot (Google Apps Script) ──► Grupo de Telegram: "¿De qué fue?"
                                                     │ respuesta (texto o voz)
                                                     ▼
                     🎤 voz → texto (Google)  ──► Claude Sonnet la entiende
                                                     │
       App FERPA ◄── pestaña "Bandeja" ◄─────────────┘
```

Si el mismo movimiento llega por el celular y por el correo, el bot pregunta **una sola vez**.

## Qué entiende el bot

Registra igual que ustedes en la app:

| Lo que responden | Lo que queda en la app |
|---|---|
| "tela Portofino para el pedido del colegio" | Gasto · Tela · "Tela — PORTOFINO" |
| "eso es de mi papá", "personal de Fercho" | Abono socio · Fermín Padre / Fermín Hijo (descuenta su disponible) |
| "pago a Angie" | Pago trabajadora · Angie |
| "abono del pedido de Juan" | Abono al pedido (descuenta su saldo) |
| "saqué del cajero para tener efectivo" | Traslado de la cuenta al efectivo de Fermín Padre o Hijo |
| "no lo registres, fue entre mis cuentas" | No se registra |

Si falta algo (por ejemplo, de cuál socio es o cuál pedido), el bot pregunta.

## Costos

| Qué | Costo al mes (unos 255 movimientos) |
|---|---|
| Telegram, Google Apps Script, MacroDroid | Gratis |
| Claude: Haiku lee los avisos y Sonnet entiende las respuestas | ~US$7 |
| Notas de voz (Google Speech-to-Text) | Gratis los primeros 60 minutos al mes (unas 240 notas cortas); después, centavos |

---

# Paso a paso

Hazlo en orden. Necesitas un computador, el celular Android de Nequi y el celular con Telegram.

**Fases:**

- **A:** Telegram, el bot y el grupo
- **B:** Claude, la clave de la API
- **C:** Google Apps Script, donde vive el bot
- **D:** El celular, con MacroDroid
- **E:** Notas de voz (opcional, se puede hacer después)

## FASE A · Telegram

### A1. Tener el token del bot
Ya lo renovaste con @BotFather. Tenlo a mano, pero **no lo pegues en ningún chat**. Solo se pega en el paso C3.

### A2. Dejar que el bot lea todo lo del grupo
Este paso es necesario para poder anotar movimientos en efectivo escribiendo normal, sin responder a un mensaje del bot.
1. En **@BotFather** escribe `/setprivacy`.
2. Elige tu bot y luego **Disable**.

> Hazlo **antes** de agregar el bot al grupo. Si el bot ya estaba en el grupo, sácalo y vuelve a agregarlo para que tome el cambio.

### A3. Crear el grupo
1. En Telegram crea un **grupo** (no un chat privado con el bot), por ejemplo **"FERPA Movimientos Nequi Efectivo"**.
2. Agrega a tu papá y al bot: *Información del grupo → Agregar miembros → busca el nombre de tu bot*.
3. Escribe en el grupo: `/start`
4. Cada uno escribe una vez en el grupo `/soy hijo` (tú) o `/soy padre` (tu papá). Así el bot sabe de qué efectivo sale lo que cada uno anota.

## FASE B · Claude

### B1. Crear la cuenta
1. Entra en **console.anthropic.com** y crea una cuenta (puede ser con el mismo Gmail).
2. Esta cuenta es aparte de tu plan de Claude; se paga por uso.

### B2. Poner saldo
1. Ve a **Settings → Billing** y revisa si aparece algún crédito gratis.
2. Si no, pulsa **Buy credits** y compra el mínimo que te deje. Para probar, unos US$5 alcanzan para varias semanas.
3. Recomendado: en **Settings → Limits** pon un **límite de gasto mensual** (por ejemplo US$10). Así nunca te cobra de más.

### B3. Crear la clave
1. Ve a **API Keys → Create Key** y ponle de nombre `FERPA bot`.
2. Copia la clave (empieza por `sk-ant-…`). Se muestra **una sola vez**.
3. Pégala por ahora en un lugar seguro, como una nota privada del celular. Se usa en el paso C3. **No la pegues en ningún chat.**

## FASE C · Google Apps Script

### C1. Crear el proyecto
1. En el computador, entra en **script.google.com** con la cuenta **fsv1963neiva@gmail.com**.
2. Pulsa **Nuevo proyecto**. Arriba, donde dice "Proyecto sin título", ponle `FERPA bot`.

> Esa cuenta debe poder **editar** el Google Sheets de la app. Si el Sheets es de otra cuenta, compártelo con `fsv1963neiva@gmail.com` como **Editor**.

### C2. Pegar el código
1. Abre el archivo [`Codigo.gs`](Codigo.gs) y copia **todo** su contenido. En GitHub está el botón *Copy raw file*.
2. En el editor de Apps Script, borra todo lo que trae `Código.gs` y pega el código.
3. Pulsa 💾 **Guardar** (o Ctrl+S).

### C3. Guardar las claves en la caja fuerte
1. En el menú de la izquierda pulsa ⚙️ **Configuración del proyecto**.
2. Baja hasta **Propiedades del script** → **Añadir propiedad del script**.
3. Crea estas tres. El nombre tiene que ir **exactamente así**:

| Propiedad | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token de @BotFather (paso A1) |
| `ANTHROPIC_API_KEY` | la clave `sk-ant-…` (paso B3) |
| `CLAVE_CELULAR` | una palabra secreta que inventes, sin espacios (ej. `ferpa-k7x92q`) |

4. Pulsa **Guardar propiedades del script**.

### C4. Conectar el grupo
1. Vuelve al editor (icono `< >` a la izquierda).
2. Arriba, al lado de ▶️ **Ejecutar**, hay una lista de funciones. Elige **`paso1_conectarGrupo`** y pulsa ▶️ **Ejecutar**.
3. La primera vez Google pide permisos:
   1. Pulsa *Revisar permisos* y elige la cuenta.
   2. Aparece "Google no verificó esta app". Es normal, porque la app es tuya. Pulsa *Configuración avanzada* → *Ir a FERPA bot (no seguro)* → *Permitir*.
4. En el grupo debe aparecer: *"👋 Hola, soy el bot de FERPA…"* ✅

> Si sale "No encontré el grupo": escribe otra vez `/start` en el grupo y vuelve a ejecutar.

### C5. Primera prueba
1. Elige **`prueba_ultimoNequi`** y pulsa ▶️ **Ejecutar**.
2. En el grupo aparece el último movimiento de Nequi del correo, marcado como **PRUEBA**.
3. **Respóndele:** mantén presionado el mensaje → **Responder**. Escribe, por ejemplo: *"tela Portofino para el pedido del colegio"*.
4. Espera hasta 1 minuto. El bot contesta *"✅ Anotado: …"*.
5. En el Google Sheets de la app aparece una fila nueva en la pestaña **Bandeja**. **Bórrala** antes de abrir la app, porque era una prueba.

> En esta prueba el bot todavía no revisa solo cada minuto. Si después de 1 minuto no contesta, ejecuta la función **`ciclo`** a mano.

### C6. Publicar el bot para el celular
1. Arriba a la derecha: **Implementar → Nueva implementación**.
2. En el engranaje ⚙️ junto a "Seleccionar tipo", elige **Aplicación web**.
3. Llena así:
   - *Ejecutar como*: **Yo (fsv1963neiva@gmail.com)**
   - *Quién tiene acceso*: **Cualquier usuario**
4. Pulsa **Implementar** y copia la **URL de la aplicación web**. Termina en `/exec`. Se usa en el paso D3.

> La URL sola no sirve: sin la `CLAVE_CELULAR` el bot rechaza los mensajes.

### C7. Activarlo
1. Elige **`paso2_activar`** y pulsa ▶️ **Ejecutar**.
2. En el grupo aparece *"✅ Bot activado"*. Desde ahora revisa todo cada minuto, pero solo pregunta por los movimientos que lleguen **después** de este momento.

## FASE D · Celular de Nequi (Android)

### D1. Notificaciones de Nequi
*Ajustes del celular → Notificaciones → Nequi Colombia → activar todas.*

### D2. Instalar MacroDroid
1. Instala **MacroDroid** desde la Play Store. Es gratis hasta 5 macros y aquí se usa 1.
2. Ábrelo y acepta la introducción.

### D3. Crear la macro
1. Pulsa **Agregar macro**.
2. **Disparador** (+):
   1. *Eventos de dispositivo → Notificación* → **Notificación recibida**.
   2. Elige la app **Nequi Colombia**. En "texto", elige *cualquiera*. Acepta.
   3. MacroDroid pide el permiso **Acceso a notificaciones**: actívalo.
3. **Acción** (+):
   1. *Aplicaciones* → **Solicitud HTTP**.
   2. Método: **POST**.
   3. URL: la del paso C6, la que termina en `/exec`.
   4. Cuerpo / parámetros (tipo *formulario*), con tres campos:
      - `clave` = tu `CLAVE_CELULAR`
      - `titulo` = toca el botón de texto mágico `...` → **Notificación → Título**
      - `texto` = botón `...` → **Notificación → Texto**
4. Ponle de nombre *Nequi → FERPA bot* y guarda ✔️.

> Los nombres de los menús pueden cambiar un poco según la versión de MacroDroid.

### D4. Que no se apague
*Ajustes del celular → Aplicaciones → MacroDroid → Batería → **Sin restricciones*** (o "No optimizar").

### D5. Prueba real
1. Haz un movimiento pequeño en Nequi, por ejemplo enviar $1.000 a tu papá.
2. En 1 o 2 minutos el bot debe preguntar en el grupo.
3. Si no pasa nada, abre la pestaña **BotCelular** del Sheets:
   - Si la notificación **aparece**, el celular envía bien. Revisa *Ejecuciones* en Apps Script para ver el error.
   - Si **no aparece**, revisa la macro: la URL, la clave y el permiso de notificaciones.

## FASE E · Notas de voz (opcional)

Claude no escucha audio. El bot convierte la nota de voz en texto con **Google Speech-to-Text** y ese texto se lo pasa a Claude Sonnet. Los primeros 60 minutos al mes son gratis.

### E1. Crear el proyecto en Google Cloud
1. Entra en **console.cloud.google.com** con `fsv1963neiva@gmail.com`.
2. Arriba, en el selector de proyecto: **Proyecto nuevo** → nombre `FERPA bot` → **Crear**.
3. Google pide activar la **facturación** con una tarjeta, aunque uses solo la parte gratis. Sigue los pasos.
   - Recomendado: en *Facturación → Presupuestos y alertas* crea un presupuesto de US$2 con aviso al correo.

### E2. Activar Speech-to-Text
1. Menú ☰ → **APIs y servicios → Biblioteca**.
2. Busca **Cloud Speech-to-Text API** → **Habilitar**.

### E3. Crear la clave
1. Menú ☰ → **APIs y servicios → Credenciales → Crear credenciales → Clave de API**.
2. Pulsa **Editar clave** (o "Restringir clave"):
   - En *Restricciones de API* elige **Restringir clave** y marca solo **Cloud Speech-to-Text API**.
   - Guarda.
3. Copia la clave.

### E4. Guardarla en el bot
En Apps Script, ve a ⚙️ **Propiedades del script** y agrega esta propiedad:

| Propiedad | Valor |
|---|---|
| `GOOGLE_SPEECH_KEY` | la clave del paso E3 |

### E5. Probar
Responde a un movimiento del bot con una **nota de voz**. El bot contesta *🎤 Entendí: "…"* y después ✅ Anotado.

> Notas de **hasta 1 minuto**. Hablen claro y con los datos: *"eso fue tela de Portofino para el pedido del colegio"*.

---

## Cómo se usa en el día a día

- **Movimientos de Nequi:** el bot pregunta solo. **Responde al mensaje del bot** (mantener presionado → Responder), con texto o con nota de voz.
- **Movimientos en efectivo:** escríbanlos normal en el grupo, sin responder a nada. Por ejemplo: *"pagué 20 mil de gasolina en efectivo"*, *"me dieron 150 mil de abono del pedido de Juan"* o *"le pagué 70 mil a Angie"*. El bot los anota en la caja de efectivo de quien escribe y pregunta si le falta algo.
- Los saludos y comentarios ("ok", "gracias") el bot los ignora.
- `/ayuda` muestra cómo usar el bot.
- Si el bot necesita más datos, hace una pregunta. Respóndela de la misma forma.
- `/pendientes` vuelve a mandar los movimientos que nadie ha explicado todavía.
- Cuando el movimiento queda registrado, el bot confirma con ✅.
- Si la app no puede aplicarlo (por ejemplo, el abono es mayor que el saldo del pedido), el bot avisa con ⚠️ y pide la corrección.
- Los movimientos se pasan a *Movimientos* cuando alguien **abre la app**.

## Ajustes (al inicio de `Codigo.gs`)

| Ajuste | Para qué sirve |
|---|---|
| `MODELO_ENTENDER` | El modelo que entiende las respuestas: `claude-sonnet-5-5` (viene puesto), `claude-haiku-5-5` (más barato) o `claude-opus-5-5` (más inteligente) |
| `MODELO_LEER` | El modelo que lee los avisos de Nequi (`claude-haiku-5-5`) |
| `PREGUNTAR_ENTRADAS: false` | Pregunta solo por la plata que **sale** |
| `MINUTOS_DUPLICADO` | Tiempo máximo entre el aviso del celular y el del correo para tomarlos como el mismo movimiento |

**Si cambias algo del código:** guarda y ve a **Implementar → Gestionar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. Así la URL de MacroDroid sigue siendo la misma.

Para apagar el bot, ejecuta **`desactivar`**.

## Dónde queda cada cosa

- **Pestaña `BotNequi`** (se crea sola): cada aviso, lo que respondieron y su estado (`pendiente`, `registrado`, `aplicado`, `omitido`, `duplicado`, `ignorado`).
- **Pestaña `BotCelular`** (se crea sola): cada notificación que manda MacroDroid.
- **Pestaña `Bandeja`**: las filas que la app convierte en movimientos.
- Si algo falla: en script.google.com abre **Ejecuciones** (menú de la izquierda) para ver los errores.
