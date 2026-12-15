/**
 * FERPA · Bot de movimientos Nequi
 *
 * Qué hace:
 *   1. Cada minuto revisa el Gmail donde llegan los avisos de Nequi
 *      (notificaciones@nequi.com.co).
 *   2. Por cada plata que sale o entra, escribe en el grupo de Telegram:
 *      cuánto, a quién / de quién, fecha y hora, y pregunta "¿De qué fue?".
 *   3. Cuando alguien del grupo RESPONDE a ese mensaje, Claude entiende la
 *      respuesta y la convierte en una fila de la pestaña "Bandeja" del
 *      Google Sheets de la app (gasto, ingreso o abono a un pedido).
 *   4. La app FERPA toma esa fila y registra el movimiento la próxima vez
 *      que alguien la abra. Si la app no la puede aplicar, el bot avisa.
 *
 * Las claves NO van en este código. Van en:
 *   ⚙️ Configuración del proyecto → Propiedades del script
 *     TELEGRAM_BOT_TOKEN   (de @BotFather)
 *     ANTHROPIC_API_KEY    (de console.anthropic.com)
 *
 * Primera vez: ejecuta paso1_conectarGrupo() y luego paso2_activar().
 */

const CONFIG = {
  SHEET_ID: '1ZGR-c_N2MKyFdOCAXVHXz60dA4lY5fgLdxU4N0R56d8', // el mismo de la app
  HOJA_BANDEJA: 'Bandeja',
  HOJA_CONFIG: 'Config',
  HOJA_BOT: 'BotNequi',            // registro del bot (se crea sola)
  // notificaciones@ = Bre-B (enviaste / recibiste) · somos@ = pagos PSE y facturas
  BUSQUEDA_GMAIL: 'from:(notificaciones@nequi.com.co OR somos@nequi.com.co) newer_than:2d',
  ETIQUETA_GMAIL: 'FERPA bot',
  MODELO: 'claude-opus-5-5',       // más barato: 'claude-haiku-5-5' (unas 40 veces menos)
  PREGUNTAR_ENTRADAS: true,        // false = solo pregunta por la plata que SALE
};

const COLS_BOT = ['gmail_id', 'recibido', 'tipo', 'valor', 'contraparte', 'fecha', 'hora',
                  'detalle', 'mensajes_bot', 'estado', 'conversacion', 'bandeja_id', 'resumen'];
const COLS_BANDEJA = ['ID', 'Creado', 'Tipo', 'Pedido', 'Cliente', 'Valor', 'Fecha', 'Categoría',
                      'Nota', 'Estado', 'Procesado', 'Resultado', 'Cantidad', 'Precio unit', 'Caja'];

// ════════════════════ PASOS DE INSTALACIÓN ════════════════════

/** Paso 1: agrega el bot al grupo, escribe /start en el grupo y ejecuta esto. */
function paso1_conectarGrupo() {
  const ups = tg_('getUpdates', { allowed_updates: ['message', 'my_chat_member'] });
  let chat = null;
  ups.forEach(u => {
    const c = (u.message && u.message.chat) || (u.my_chat_member && u.my_chat_member.chat);
    if (c && (c.type === 'group' || c.type === 'supergroup')) chat = c;
  });
  if (!chat) throw new Error('No encontré el grupo. Agrega el bot al grupo, escribe /start en el grupo y vuelve a ejecutar.');
  setProp_('TELEGRAM_CHAT_ID', chat.id);
  if (ups.length) setProp_('TG_OFFSET', ups[ups.length - 1].update_id + 1);
  enviar_('👋 Hola, soy el bot de FERPA. Desde ahora les pregunto aquí por cada movimiento de Nequi.\n\n' +
          'Para contestarme, mantengan presionado mi mensaje → Responder, y escriban de qué fue.');
  Logger.log('Grupo conectado: ' + chat.title + ' (' + chat.id + ')');
}

/** Paso 2: activa la revisión automática cada minuto. Solo avisa de correos que lleguen DESDE AHORA. */
function paso2_activar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ciclo')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('ciclo').timeBased().everyMinutes(1).create();
  setProp_('INICIO_MS', Date.now());
  hojaBot_(); hojaBandeja_();
  enviar_('✅ Bot activado. Revisaré el correo de Nequi cada minuto.');
}

/** Para apagar el bot. */
function desactivar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ciclo')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/** Prueba: toma el último correo de Nequi (aunque sea viejo) y pregunta por él en el grupo. */
function prueba_ultimoNequi() {
  const hilos = GmailApp.search('from:(notificaciones@nequi.com.co OR somos@nequi.com.co)', 0, 1);
  if (!hilos.length) throw new Error('No hay correos de Nequi en este Gmail.');
  const msgs = hilos[0].getMessages();
  procesarCorreo_(msgs[msgs.length - 1], hojaBot_(), true);
}

// ════════════════════ CICLO (cada minuto) ════════════════════

function ciclo() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    paso_('Telegram', revisarTelegram_);
    paso_('Correo', revisarCorreo_);
    paso_('Resultados', revisarResultados_);
  } finally {
    lock.releaseLock();
  }
}

function paso_(nombre, fn) {
  try { fn(); } catch (e) { console.error(nombre + ': ' + (e && e.stack || e)); }
}

// ════════════════════ 1. CORREO DE NEQUI ════════════════════

function revisarCorreo_() {
  const inicio = Number(prop_('INICIO_MS') || Date.now());
  const hoja = hojaBot_();
  const vistos = new Set(filasBot_(hoja).map(f => f.gmail_id));
  const etiqueta = GmailApp.getUserLabelByName(CONFIG.ETIQUETA_GMAIL) || GmailApp.createLabel(CONFIG.ETIQUETA_GMAIL);
  const hilos = GmailApp.search(CONFIG.BUSQUEDA_GMAIL, 0, 30);
  hilos.forEach(hilo => {
    hilo.getMessages().forEach(m => {
      if (vistos.has(m.getId())) return;
      if (m.getDate().getTime() < inicio) return;               // correos de antes de activar el bot
      if (!/(notificaciones|somos)@nequi\.com\.co/i.test(m.getFrom())) return;
      try {
        procesarCorreo_(m, hoja, false);
        vistos.add(m.getId());
        hilo.addLabel(etiqueta);
      } catch (e) {
        console.error('Correo ' + m.getId() + ': ' + e);         // se reintenta en el siguiente minuto
      }
    });
  });
}

function procesarCorreo_(m, hoja, esPrueba) {
  const texto = ('Asunto: ' + m.getSubject() + '\nFecha del correo: ' + m.getDate() + '\n\n' +
                 (m.getPlainBody() || htmlATexto_(m.getBody()))).slice(0, 6000);
  const d = claude_(SISTEMA_EXTRAER, texto, ESQUEMA_EXTRAER, 'low');
  const base = {
    gmail_id: m.getId() + (esPrueba ? '-prueba-' + Date.now() : ''),
    recibido: new Date(), tipo: d.tipo, valor: d.valor, contraparte: d.contraparte,
    fecha: d.fecha, hora: d.hora, detalle: d.detalle, mensajes_bot: '', conversacion: '[]',
    bandeja_id: '', resumen: '',
  };
  if (!d.es_movimiento || !(d.valor > 0) || (d.tipo === 'entrada' && !CONFIG.PREGUNTAR_ENTRADAS)) {
    agregarFilaBot_(hoja, Object.assign(base, { estado: 'ignorado' }));
    return;
  }
  const sale = d.tipo === 'salida';
  const msg = enviar_(
    (sale ? '💸 SALIÓ plata de Nequi' : '💰 ENTRÓ plata a Nequi') + (esPrueba ? ' (PRUEBA)' : '') + '\n\n' +
    '💵 ' + pesos_(d.valor) + '\n' +
    (sale ? '👤 Para: ' : '👤 De: ') + (d.contraparte || '—') + '\n' +
    (d.detalle ? 'ℹ️ ' + d.detalle + '\n' : '') +
    '📅 ' + fechaBonita_(d.fecha) + (d.hora ? ' · ' + d.hora : '') + '\n\n' +
    (sale ? '¿De qué fue este gasto?' : '¿De qué fue? (¿abono de qué pedido / cliente?)') + '\n' +
    '↩️ Respondan a este mensaje.'
  );
  agregarFilaBot_(hoja, Object.assign(base, { estado: 'pendiente', mensajes_bot: String(msg.message_id) }));
}

// ════════════════════ 2. RESPUESTAS EN TELEGRAM ════════════════════

function revisarTelegram_() {
  const ups = tg_('getUpdates', { offset: Number(prop_('TG_OFFSET') || 0), timeout: 0, allowed_updates: ['message'] });
  ups.forEach(u => {
    setProp_('TG_OFFSET', u.update_id + 1);
    const m = u.message;
    if (!m || !m.text || String(m.chat.id) !== String(prop_('TELEGRAM_CHAT_ID'))) return;
    try {
      atenderMensaje_(m);
    } catch (e) {
      console.error(e && e.stack || e);
      enviar_('⚠️ No pude procesar eso: ' + e.message + '\nIntenten responder otra vez.', m.message_id);
    }
  });
}

function atenderMensaje_(m) {
  const texto = m.text.trim();
  const hoja = hojaBot_();
  const pendientes = filasBot_(hoja).filter(f => f.estado === 'pendiente');

  if (/^\/pendientes/i.test(texto)) {
    enviar_(pendientes.length
      ? '⏳ Movimientos sin explicar:\n\n' + pendientes.map(f =>
          '• ' + pesos_(f.valor) + (f.tipo === 'salida' ? ' para ' : ' de ') + f.contraparte + ' — ' + fechaBonita_(f.fecha)).join('\n')
      : '✅ No hay movimientos pendientes.', m.message_id);
    pendientes.forEach(f => {
      const nuevo = enviar_('↩️ Respondan aquí: ' + pesos_(f.valor) + (f.tipo === 'salida' ? ' para ' : ' de ') + f.contraparte + ' — ¿de qué fue?');
      actualizarFilaBot_(hoja, f, { mensajes_bot: f.mensajes_bot + ',' + nuevo.message_id });
    });
    return;
  }
  if (texto.startsWith('/')) return;

  let fila = null;
  if (m.reply_to_message) {
    const id = String(m.reply_to_message.message_id);
    fila = pendientes.find(f => String(f.mensajes_bot).split(',').indexOf(id) >= 0);
    if (!fila) return; // respondieron a otro mensaje que no es un movimiento pendiente
  } else if (pendientes.length === 1) {
    fila = pendientes[0];
  } else {
    if (pendientes.length > 1) enviar_('Hay ' + pendientes.length + ' movimientos pendientes. Respondan directamente al mensaje del movimiento (mantener presionado → Responder).', m.message_id);
    return;
  }

  const autor = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  const conv = JSON.parse(fila.conversacion || '[]');
  conv.push({ de: autor, texto: texto });

  const r = claude_(SISTEMA_INTERPRETAR, contextoInterpretar_(fila, conv), ESQUEMA_INTERPRETAR, 'medium');

  if (r.accion === 'preguntar') {
    conv.push({ de: 'bot', texto: r.pregunta });
    const p = enviar_('🤔 ' + r.pregunta, m.message_id);
    actualizarFilaBot_(hoja, fila, { conversacion: JSON.stringify(conv), mensajes_bot: fila.mensajes_bot + ',' + p.message_id });
    return;
  }

  const idBandeja = 'NEQ-' + fila.gmail_id;
  hojaBandeja_().appendRow([idBandeja, new Date(), r.tipo, r.pedido, r.cliente, Number(fila.valor),
                            fila.fecha, r.categoria, r.nota, '', '', '', '', '', ''].map(celda_));
  actualizarFilaBot_(hoja, fila, { estado: 'registrado', conversacion: JSON.stringify(conv), bandeja_id: idBandeja, resumen: r.resumen });
  enviar_('✅ Anotado: ' + r.resumen + '\n(Se registra en la app en cuanto alguien la abra.)', m.message_id);
}

// ════════════════════ 3. RESULTADO EN LA APP ════════════════════

/** Revisa si la app ya procesó las filas que el bot puso en la Bandeja y avisa si hubo error. */
function revisarResultados_() {
  const hoja = hojaBot_();
  const registradas = filasBot_(hoja).filter(f => f.estado === 'registrado' && f.bandeja_id);
  if (!registradas.length) return;
  const datos = hojaBandeja_().getDataRange().getValues();
  const porId = {};
  datos.slice(1).forEach(r => { porId[String(r[0]).trim()] = { estado: String(r[9]).trim().toLowerCase(), resultado: r[11] }; });
  registradas.forEach(f => {
    const b = porId[f.bandeja_id];
    if (!b) return;
    if (b.estado === 'procesado') actualizarFilaBot_(hoja, f, { estado: 'aplicado' });
    if (b.estado === 'error') {
      actualizarFilaBot_(hoja, f, { estado: 'pendiente', conversacion: JSON.stringify(
        JSON.parse(f.conversacion || '[]').concat([{ de: 'app', texto: 'La app no lo pudo registrar: ' + b.resultado }])) });
      const ids = String(f.mensajes_bot).split(',');
      const aviso = enviar_('⚠️ La app no pudo registrar ' + pesos_(f.valor) + ' (' + f.contraparte + '):\n' + b.resultado +
                            '\n\n↩️ Respondan a este mensaje con la corrección.', ids[0]);
      actualizarFilaBot_(hoja, f, { mensajes_bot: f.mensajes_bot + ',' + aviso.message_id });
    }
  });
}

// ════════════════════ CLAUDE ════════════════════

const SISTEMA_EXTRAER =
  'Extraes datos de correos de notificación de Nequi (Colombia). Devuelve el movimiento de dinero que describe el correo. ' +
  'tipo "salida" si la plata salió de la cuenta (envío Bre-B, pago PSE, pago de factura, compra, retiro), "entrada" si llegó. ' +
  'valor en pesos como número entero (291.000 → 291000). contraparte: nombre de la persona o comercio (y la llave o banco si aparece). ' +
  'fecha en formato AAAA-MM-DD; hora como aparece (ej. "6:17 pm"). detalle: dato útil corto (banco de origen, llave, referencia) o "". ' +
  'Si el correo no es un movimiento de dinero (publicidad, código de seguridad, etc.), es_movimiento=false y los demás campos vacíos o 0.';

const ESQUEMA_EXTRAER = {
  type: 'object',
  properties: {
    es_movimiento: { type: 'boolean' },
    tipo: { type: 'string', enum: ['entrada', 'salida'] },
    valor: { type: 'number' },
    contraparte: { type: 'string' },
    fecha: { type: 'string' },
    hora: { type: 'string' },
    detalle: { type: 'string' },
  },
  required: ['es_movimiento', 'tipo', 'valor', 'contraparte', 'fecha', 'hora', 'detalle'],
  additionalProperties: false,
};

const SISTEMA_INTERPRETAR =
  'Eres el asistente contable de FERPA, una empresa familiar de ropa deportiva (uniformes, camisetas sublimadas) en Neiva, Colombia. ' +
  'Fermín y su papá te explican por Telegram de qué fue un movimiento de la cuenta Nequi de la empresa. ' +
  'Tu trabajo: convertir esa explicación en UN registro para la app FERPA.\n\n' +
  'Reglas de la app:\n' +
  '- Plata que SALE → tipo "gasto". Elige la categoría de la lista de categorías usadas (respeta mayúsculas y tildes). ' +
  'Solo inventa una nueva si de verdad ninguna sirve.\n' +
  '- Plata que ENTRA de un cliente para un pedido → tipo "abono", con el ID del pedido en "pedido" (ej. PED-012) y el cliente en "cliente". ' +
  'El valor no puede superar el saldo del pedido. Si no sabes cuál pedido es y hay varios del cliente, pregunta.\n' +
  '- Otra plata que ENTRA (aporte de socio, préstamo, otro ingreso) → tipo "ingreso" con su categoría (ej. "Abono socio", "Otro ingreso").\n' +
  '- "nota": descripción corta al estilo de la app, por ejemplo "Tela FACOL — NEQUI Fermín", "Cuellos — Julia Hernandez NEQUI", ' +
  '"Transporte tela — NEQUI". Para abonos, la nota puede ir vacía o con un detalle útil.\n' +
  '- Si la respuesta es suficiente, accion="registrar" y "pregunta" vacía. Si falta algo importante o es ambigua, ' +
  'accion="preguntar" con UNA pregunta corta y concreta (puedes sugerir opciones). No preguntes por lo que ya sabes del correo.\n' +
  '- "resumen": una línea para confirmar en el grupo, ej. "Gasto $20.000 · Tela · Tela FACOL — NEQUI Fermín".\n' +
  '- Campos que no aplican van como "".';

const ESQUEMA_INTERPRETAR = {
  type: 'object',
  properties: {
    accion: { type: 'string', enum: ['registrar', 'preguntar'] },
    pregunta: { type: 'string' },
    tipo: { type: 'string', enum: ['gasto', 'ingreso', 'abono'] },
    pedido: { type: 'string' },
    cliente: { type: 'string' },
    categoria: { type: 'string' },
    nota: { type: 'string' },
    resumen: { type: 'string' },
  },
  required: ['accion', 'pregunta', 'tipo', 'pedido', 'cliente', 'categoria', 'nota', 'resumen'],
  additionalProperties: false,
};

function contextoInterpretar_(fila, conv) {
  const estado = leerEstadoApp_();
  const movs = estado.movimientos || [];
  const cuenta = {};
  movs.forEach(x => { const k = (x.tipo === 'entrada' ? 'entrada: ' : 'salida: ') + x.cat; cuenta[k] = (cuenta[k] || 0) + 1; });
  const categorias = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]);
  const recientes = movs.slice(-25).map(x => x.fecha + ' | ' + x.tipo + ' | ' + x.cat + ' | ' + x.desc + ' | ' + x.valor);
  const pedidos = (estado.pedidos || [])
    .filter(p => (p.saldo || 0) > 0 && p.estado !== 'cancelado')
    .slice(-80)
    .map(p => p.id + ' | ' + p.cliente + ' | ' + (p.desc || p.tipo || '') + ' | total ' + p.total + ' | saldo ' + p.saldo);

  return '## Movimiento de Nequi\n' +
    'Tipo: ' + fila.tipo + ' (' + (fila.tipo === 'salida' ? 'salió plata' : 'entró plata') + ')\n' +
    'Valor: ' + pesos_(fila.valor) + '\n' +
    (fila.tipo === 'salida' ? 'Para: ' : 'De: ') + fila.contraparte + '\n' +
    'Detalle: ' + (fila.detalle || '—') + '\n' +
    'Fecha: ' + fila.fecha + ' ' + (fila.hora || '') + '\n\n' +
    '## Conversación en el grupo (la última es la más reciente)\n' +
    conv.map(c => c.de + ': ' + c.texto).join('\n') + '\n\n' +
    '## Categorías usadas en la app (de más a menos usada)\n' + categorias.join('\n') + '\n\n' +
    '## Últimos movimientos registrados (fecha | tipo | categoría | descripción | valor)\n' + recientes.join('\n') + '\n\n' +
    '## Pedidos con saldo pendiente (id | cliente | descripción | total | saldo)\n' + (pedidos.join('\n') || '(ninguno)');
}

function claude_(sistema, usuario, esquema, effort) {
  const key = prop_('ANTHROPIC_API_KEY');
  if (!key) throw new Error('Falta ANTHROPIC_API_KEY en Propiedades del script');
  const body = {
    model: CONFIG.MODELO,
    max_tokens: 16000,
    system: sistema,
    messages: [{ role: 'user', content: usuario }],
    output_config: { effort: effort, format: { type: 'json_schema', schema: esquema } },
  };
  // Si Claude rechaza el mensaje, otro modelo lo intenta (Haiku no tiene esta opción)
  const conRespaldo = CONFIG.MODELO.indexOf('haiku') < 0;
  if (conRespaldo) body.fallbacks = 'default';
  const cabeceras = { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
  if (conRespaldo) cabeceras['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: cabeceras,
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  const j = JSON.parse(r.getContentText());
  if (r.getResponseCode() !== 200) throw new Error('Claude ' + r.getResponseCode() + ': ' + ((j.error && j.error.message) || '').slice(0, 300));
  if (j.stop_reason === 'refusal') throw new Error('Claude no quiso procesar este mensaje');
  if (j.stop_reason === 'max_tokens') throw new Error('Respuesta de Claude incompleta');
  const t = (j.content || []).find(b => b.type === 'text');
  if (!t) throw new Error('Claude no devolvió respuesta');
  return JSON.parse(t.text);
}

// ════════════════════ TELEGRAM ════════════════════

function tg_(metodo, datos) {
  const token = prop_('TELEGRAM_BOT_TOKEN');
  if (!token) throw new Error('Falta TELEGRAM_BOT_TOKEN en Propiedades del script');
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + metodo, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(datos || {}), muteHttpExceptions: true,
  });
  const j = JSON.parse(r.getContentText());
  if (!j.ok) throw new Error('Telegram ' + metodo + ': ' + j.description);
  return j.result;
}

function enviar_(texto, responderA) {
  const chat = prop_('TELEGRAM_CHAT_ID');
  if (!chat) throw new Error('Falta conectar el grupo: ejecuta paso1_conectarGrupo()');
  const d = { chat_id: chat, text: texto };
  if (responderA) d.reply_parameters = { message_id: Number(responderA), allow_sending_without_reply: true };
  return tg_('sendMessage', d);
}

// ════════════════════ HOJAS ════════════════════

function libro_() { return SpreadsheetApp.openById(CONFIG.SHEET_ID); }

function hojaBot_() {
  const libro = libro_();
  let h = libro.getSheetByName(CONFIG.HOJA_BOT);
  if (!h) { h = libro.insertSheet(CONFIG.HOJA_BOT); h.appendRow(COLS_BOT); h.setFrozenRows(1); }
  return h;
}

function hojaBandeja_() {
  const libro = libro_();
  let h = libro.getSheetByName(CONFIG.HOJA_BANDEJA);
  if (!h) { h = libro.insertSheet(CONFIG.HOJA_BANDEJA); h.appendRow(COLS_BANDEJA); h.setFrozenRows(1); }
  return h;
}

function filasBot_(hoja) {
  const v = hoja.getDataRange().getValues();
  return v.slice(1).map((r, i) => {
    const o = { _fila: i + 2 };
    COLS_BOT.forEach((c, j) => { o[c] = r[j] instanceof Date ? r[j] : String(r[j] == null ? '' : r[j]); });
    return o;
  });
}

// Los textos se guardan con ' delante para que Sheets no los convierta en fechas o números.
function celda_(v) { return v == null ? '' : (typeof v === 'string' && v !== '' ? "'" + v : v); }

function agregarFilaBot_(hoja, o) {
  hoja.appendRow(COLS_BOT.map(c => celda_(o[c])));
}

function actualizarFilaBot_(hoja, fila, cambios) {
  Object.keys(cambios).forEach(c => {
    fila[c] = cambios[c];
    hoja.getRange(fila._fila, COLS_BOT.indexOf(c) + 1).setValue(celda_(cambios[c]));
  });
}

/** Lee el estado completo de la app (pedidos, movimientos...) que la app guarda en la pestaña Config. */
function leerEstadoApp_() {
  const h = libro_().getSheetByName(CONFIG.HOJA_CONFIG);
  if (!h) return {};
  const json = h.getRange('A1:A' + Math.max(1, h.getLastRow())).getValues().map(r => r[0] || '').join('');
  try { return json ? JSON.parse(json) : {}; } catch (e) { return {}; }
}

// ════════════════════ UTILIDADES ════════════════════

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }

function pesos_(v) {
  return '$' + String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function fechaBonita_(f) {
  const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(f);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return Number(m[3]) + ' ' + meses[Number(m[2]) - 1] + ' ' + m[1];
}

function htmlATexto_(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/tr>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n')
    .trim();
}
