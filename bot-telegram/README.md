# Bot de movimientos Nequi (Telegram + Claude)

Cada vez que entra o sale plata de la cuenta Nequi de FERPA, el bot escribe en el grupo de Telegram y pregunta **de qué fue**. Fermín o su papá le responden con texto, Claude lo entiende y el movimiento queda en la **Bandeja** de la app. La app lo registra en *Movimientos* la próxima vez que alguien la abra.

```
Correos de Nequi ──► Bot (Google Apps Script) ──► Grupo de Telegram: "¿De qué fue?"
                                                         │ respuesta
                                                         ▼
                     App FERPA ◄── pestaña "Bandeja" ◄── Claude la interpreta
```

## Lo que necesitas

| Qué | Dónde se consigue |
|---|---|
| Token del bot | En Telegram, con **@BotFather** |
| Clave de Claude | **console.anthropic.com** → API Keys (servicio de pago aparte; cada movimiento cuesta unos centavos) |
| Cuenta de Google | **fsv1963neiva@gmail.com**: es la que recibe los correos de Nequi y debe poder **editar** el Google Sheets de la app |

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
3. Crea estas dos propiedades:

| Propiedad | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token del paso 1 |
| `ANTHROPIC_API_KEY` | la clave de console.anthropic.com |

4. Pulsa **Guardar propiedades del script**.

> Así las claves no aparecen en el código y nadie las ve aunque vea el código.

### 5. Conecta el grupo
1. Vuelve al editor (icono `< >`).
2. Arriba, en la lista de funciones, elige **`paso1_conectarGrupo`** y pulsa ▶️ **Ejecutar**.
3. La primera vez Google pide permisos: pulsa *Revisar permisos* → elige la cuenta → *Configuración avanzada* → *Ir a FERPA bot* → *Permitir*. Esos permisos son para leer Gmail, editar el Sheets y conectarse a Telegram y Claude.
4. En el grupo debe aparecer: *"👋 Hola, soy el bot de FERPA…"*.

### 6. Haz una prueba
1. Elige **`prueba_ultimoNequi`** y pulsa ▶️ **Ejecutar**.
2. El bot publicará en el grupo el último movimiento de Nequi, marcado como PRUEBA.
3. Respóndele (mantén presionado el mensaje → **Responder**). Por ejemplo: *"tela Facol para el pedido del colegio"*.
4. El bot contestará *"✅ Anotado: …"* y aparecerá una fila nueva en la pestaña **Bandeja** del Sheets.
5. Si era solo una prueba, borra esa fila de la Bandeja **antes** de abrir la app.

### 7. Actívalo
1. Elige **`paso2_activar`** y pulsa ▶️ **Ejecutar**.
2. Desde ese momento revisa el correo cada minuto. Solo pregunta por los movimientos que lleguen **después** de activarlo.

## Cómo se usa en el día a día

- **Responde siempre al mensaje del bot** (mantener presionado → Responder). Así sabe de qué movimiento hablas, aunque haya varios pendientes.
- Si el bot necesita más datos, hace una pregunta. Respóndela de la misma forma.
- `/pendientes` muestra los movimientos que nadie ha explicado todavía.
- Cuando el movimiento queda registrado, el bot confirma con ✅.
- Si la app no puede aplicarlo (por ejemplo, el abono es mayor que el saldo del pedido), el bot avisa con ⚠️ y pide la corrección.

## Ajustes (al inicio de `Codigo.gs`)

| Ajuste | Para qué sirve |
|---|---|
| `PREGUNTAR_ENTRADAS: false` | Pregunta solo por la plata que **sale** |
| `MODELO` | El modelo de Claude. `claude-opus-5-5` es el más capaz (unos $0,05 dólares por movimiento); `claude-haiku-5-5` cuesta unas 40 veces menos |

Para apagar el bot, ejecuta **`desactivar`**.

## Dónde queda cada cosa

- El bot lee los avisos de `notificaciones@nequi.com.co` (Bre-B) y de `somos@nequi.com.co` (pagos PSE y facturas). Los movimientos de los que Nequi no manda correo no le llegan al bot; esos hay que anotarlos a mano en la app.
- **Pestaña `BotNequi`** (se crea sola): cada correo de Nequi, lo que respondieron y su estado (`pendiente`, `registrado`, `aplicado`, `ignorado`).
- **Pestaña `Bandeja`**: las filas que la app convierte en movimientos.
- Si algo falla: en script.google.com abre **Ejecuciones** (menú de la izquierda) para ver los errores.
