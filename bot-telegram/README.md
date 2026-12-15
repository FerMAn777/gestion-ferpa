# Bot de movimientos Nequi (Telegram + Claude)

Cada vez que entra o sale plata de la cuenta Nequi de FERPA, el bot escribe en el grupo de Telegram y pregunta **de qué fue**. Fermín o su papá le responden con texto, Claude lo entiende y el movimiento queda en la **Bandeja** de la app. La app lo registra la próxima vez que alguien la abra.

```
Notificación de Nequi en el celular ──► MacroDroid ──┐
Correo de Nequi (Bre-B, PSE, facturas) ──────────────┤
                                                     ▼
                     Bot (Google Apps Script) ──► Grupo de Telegram: "¿De qué fue?"
                                                     │ respuesta
                                                     ▼
       App FERPA ◄── pestaña "Bandeja" ◄── Claude la interpreta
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

## Lo que necesitas

| Qué | Dónde se consigue | Costo |
|---|---|---|
| Token del bot | En Telegram, con **@BotFather** | Gratis |
| Clave de Claude | **console.anthropic.com** → API Keys | De pago, por uso (ver abajo) |
| Google Apps Script | Con la cuenta **fsv1963neiva@gmail.com**, que debe poder **editar** el Google Sheets de la app | Gratis |
| MacroDroid | Play Store, en el celular Android donde está Nequi | Gratis hasta 5 macros (el bot usa 1) |

### Costo aproximado de Claude

Con unos 255 movimientos al mes, como en noviembre de 2026:

| Configuración (`MODELO_ENTENDER`) | Al mes |
|---|---|
| `claude-haiku-5-5` (el más barato) | ~US$0,50 |
| **`claude-sonnet-5-5` (recomendado, viene puesto)** | ~US$7 |
| `claude-opus-5-5` (el más inteligente) | ~US$14 |

Para leer el aviso de Nequi siempre se usa Haiku (`MODELO_LEER`), que cuesta casi nada.

## Paso a paso

### 1. Crea un token nuevo para el bot
1. En Telegram abre **@BotFather**.
2. Escribe `/revoke`, elige tu bot y copia el token nuevo. Si todavía no tienes bot, escribe `/newbot`.
3. **No pegues el token en ningún chat.** Solo va en el paso 4.

### 2. Crea el grupo
1. Crea un grupo de Telegram con tu papá.
2. Agrega el bot al grupo.
3. Escribe `/start` en el grupo.

### 3. Crea el proyecto en Google Apps Script
1. Entra en **script.google.com** con la cuenta **fsv1963neiva@gmail.com**.
2. Pulsa **Nuevo proyecto** y ponle de nombre `FERPA bot`.
3. Borra lo que trae el archivo `Código.gs` y pega **todo** el contenido de [`Codigo.gs`](Codigo.gs).
4. Pulsa 💾 **Guardar**.

### 4. Guarda las claves en la caja fuerte
1. Abre ⚙️ **Configuración del proyecto** (menú de la izquierda).
2. Baja hasta **Propiedades del script** y pulsa **Añadir propiedad del script**.
3. Crea estas tres propiedades:

| Propiedad | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token del paso 1 |
| `ANTHROPIC_API_KEY` | la clave de console.anthropic.com |
| `CLAVE_CELULAR` | una palabra secreta que ustedes inventen (ej. `ferpa-k7x92q`), sin espacios |

4. Pulsa **Guardar propiedades del script**.

> Así las claves no aparecen en el código y nadie las ve aunque vea el código.

### 5. Conecta el grupo
1. Vuelve al editor (icono `< >`).
2. Arriba, en la lista de funciones, elige **`paso1_conectarGrupo`** y pulsa ▶️ **Ejecutar**.
3. La primera vez Google pide permisos: pulsa *Revisar permisos* → elige la cuenta → *Configuración avanzada* → *Ir a FERPA bot* → *Permitir*. Esos permisos son para leer Gmail, editar el Sheets y conectarse a Telegram y Claude.
4. En el grupo debe aparecer: *"👋 Hola, soy el bot de FERPA…"*.

### 6. Haz una prueba
1. Elige **`prueba_ultimoNequi`** y pulsa ▶️ **Ejecutar**.
2. El bot publicará en el grupo el último movimiento de Nequi del correo, marcado como PRUEBA.
3. Respóndele (mantén presionado el mensaje → **Responder**). Por ejemplo: *"tela Portofino para el pedido del colegio"*.
4. El bot contestará *"✅ Anotado: …"* y aparecerá una fila nueva en la pestaña **Bandeja** del Sheets.
5. Si era solo una prueba, borra esa fila de la Bandeja **antes** de abrir la app.

### 7. Publica el bot para el celular
1. Arriba a la derecha pulsa **Implementar → Nueva implementación**.
2. En el engranaje ⚙️ elige **Aplicación web**.
3. Llena así:
   - *Ejecutar como*: **Yo (fsv1963neiva@gmail.com)**
   - *Quién tiene acceso*: **Cualquier usuario**
4. Pulsa **Implementar** y copia la **URL de la aplicación web**. Termina en `/exec`.

> La URL sola no sirve: sin la `CLAVE_CELULAR` el bot rechaza los mensajes.

### 8. Actívalo
1. En el editor elige **`paso2_activar`** y pulsa ▶️ **Ejecutar**.
2. Desde ese momento solo pregunta por los movimientos que lleguen **después** de activarlo.

### 9. Configura MacroDroid en el celular de Nequi (Android)
1. Asegúrate de que las notificaciones de Nequi estén activadas: *Ajustes del celular → Notificaciones → Nequi Colombia → activar*.
2. Instala **MacroDroid** desde la Play Store y ábrelo.
3. Pulsa **Agregar macro**.
4. **Disparador** (+): *Eventos de dispositivo → Notificación* → **Notificación recibida** → elige la app **Nequi Colombia** → texto: *cualquiera* → Aceptar.
   - MacroDroid te pedirá el permiso **Acceso a notificaciones**: actívalo.
5. **Acción** (+): *Aplicaciones* → **Solicitud HTTP**:
   - Método: **POST**
   - URL: la URL del paso 7, la que termina en `/exec`
   - Cuerpo / parámetros (tipo *formulario*, `application/x-www-form-urlencoded`), con tres campos:
     - `clave` = tu `CLAVE_CELULAR`
     - `titulo` = toca el botón de texto mágico `...` → **Notificación → Título**
     - `texto` = botón `...` → **Notificación → Texto**
6. Ponle de nombre *Nequi → FERPA bot* y guarda.
7. Para que MacroDroid no se cierre solo: *Ajustes del celular → Batería → MacroDroid → **Sin restricciones***.

**Prueba:** haz un movimiento pequeño en Nequi. En menos de 2 minutos el bot debe preguntar en el grupo. Si no pasa nada, revisa la pestaña **BotCelular** del Sheets: si la notificación aparece ahí, el celular sí está enviando bien.

> Los nombres de los menús de MacroDroid pueden cambiar un poco según la versión.

## Cómo se usa en el día a día

- **Responde siempre al mensaje del bot** (mantener presionado → Responder). Así sabe de qué movimiento hablas, aunque haya varios pendientes.
- Si el bot necesita más datos, hace una pregunta. Respóndela de la misma forma.
- `/pendientes` muestra los movimientos que nadie ha explicado todavía.
- Cuando el movimiento queda registrado, el bot confirma con ✅.
- Si la app no puede aplicarlo (por ejemplo, el abono es mayor que el saldo del pedido), el bot avisa con ⚠️ y pide la corrección.

## Ajustes (al inicio de `Codigo.gs`)

| Ajuste | Para qué sirve |
|---|---|
| `MODELO_ENTENDER` | El modelo que entiende las respuestas: Haiku, Sonnet (viene puesto) u Opus |
| `MODELO_LEER` | El modelo que lee los avisos de Nequi (Haiku) |
| `PREGUNTAR_ENTRADAS: false` | Pregunta solo por la plata que **sale** |
| `MINUTOS_DUPLICADO` | Tiempo máximo entre el aviso del celular y el del correo para tomarlos como el mismo movimiento |

Si cambias algo del código, vuelve a guardar y en **Implementar → Gestionar implementaciones** edita la implementación con **Nueva versión**. Así la URL sigue siendo la misma.

Para apagar el bot, ejecuta **`desactivar`**.

## Dónde queda cada cosa

- **Pestaña `BotNequi`** (se crea sola): cada aviso, lo que respondieron y su estado (`pendiente`, `registrado`, `aplicado`, `omitido`, `duplicado`, `ignorado`).
- **Pestaña `BotCelular`** (se crea sola): cada notificación que manda MacroDroid.
- **Pestaña `Bandeja`**: las filas que la app convierte en movimientos.
- Si algo falla: en script.google.com abre **Ejecuciones** (menú de la izquierda) para ver los errores.
