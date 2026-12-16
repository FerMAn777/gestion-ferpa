/**
 * FERPA · Bot de movimientos Nequi
 *
 * Qué hace:
 *   1. Recibe los avisos de Nequi por dos caminos:
 *        - el celular Android (MacroDroid reenvía cada notificación de Nequi), y
 *        - el Gmail (avisos de Bre-B, PSE y facturas), revisado cada minuto.
 *      Si el mismo movimiento llega por los dos caminos, pregunta una sola vez.
 *   2. Por cada plata que sale o entra, escribe en el grupo de Telegram:
 *      cuánto, a quién / de quién, fecha y hora, y pregunta "¿De qué fue?".
 *   3. Cuando alguien del grupo RESPONDE a ese mensaje, Claude entiende la
 *      respuesta y la convierte en una fila de la pestaña "Bandeja" del
 *      Google Sheets de la app (gasto, abono socio, pago trabajadora, abono a
 *      pedido, ingreso o traslado entre cajas).
 *   4. La app FERPA toma esa fila y registra el movimiento la próxima vez
 *      que alguien la abra. Si la app no la puede aplicar, el bot avisa.
 *
 * Las claves NO van en este código. Van en:
 *   ⚙️ Configuración del proyecto → Propiedades del script
 *     TELEGRAM_BOT_TOKEN   (de @BotFather)
 *     ANTHROPIC_API_KEY    (de console.anthropic.com)
 *     CLAVE_CELULAR        (una palabra secreta inventada por ustedes, para MacroDroid)
 *     GOOGLE_SPEECH_KEY    (opcional, para entender notas de voz)
 *
 * Primera vez: ejecuta paso1_conectarGrupo() y luego paso2_activar().
 */

const CONFIG = {
  SHEET_ID: '1ZGR-c_N2MKyFdOCAXVHXz60dA4lY5fgLdxU4N0R56d8', // el mismo de la app
  HOJA_BANDEJA: 'Bandeja',
  HOJA_CONFIG: 'Config',
  HOJA_BOT: 'BotNequi',            // registro del bot (se crea sola)
  HOJA_CELULAR: 'BotCelular',      // notificaciones que manda MacroDroid (se crea sola)
  // notificaciones@ = Bre-B (enviaste / recibiste) · somos@ = pagos PSE y facturas
  BUSQUEDA_GMAIL: 'from:(notificaciones@nequi.com.co OR somos@nequi.com.co) newer_than:2d',
  ETIQUETA_GMAIL: 'FERPA bot',
  // Modelo para LEER el aviso de Nequi (tarea sencilla: el más barato basta)
  MODELO_LEER: 'claude-haiku-5-5',
  // Modelo para ENTENDER la respuesta del grupo y decidir cómo se registra.
  //   'claude-haiku-5-5'  → el más barato; puede equivocarse más en casos dudosos
  //   'claude-sonnet-5-5' → recomendado: buen criterio a buen precio
  //   'claude-opus-5-5'   → el más inteligente y el más caro
  MODELO_ENTENDER: 'claude-sonnet-5-5',
  PREGUNTAR_ENTRADAS: true,        // false = solo pregunta por la plata que SALE
  MINUTOS_DUPLICADO: 15,           // mismo valor por celular y por correo en este rango = mismo movimiento
};

const COLS_BOT = ['aviso_id', 'recibido', 'tipo', 'valor', 'contraparte', 'fecha', 'hora',
                  'detalle', 'mensajes_bot', 'estado', 'conversacion', 'bandeja_id', 'resumen', 'fuente'];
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

/** Paso 2: activa la revisión automática cada minuto. Solo avisa de movimientos que lleguen DESDE AHORA. */
function paso2_activar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ciclo')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('ciclo').timeBased().everyMinutes(1).create();
  setProp_('INICIO_MS', Date.now());
  hojaBot_(); hojaBandeja_(); colaCelular_();
  enviar_('✅ Bot activado. Les preguntaré por cada movimiento de Nequi.');
}

/** Para apagar el bot. */
function desactivar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'ciclo')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/** Prueba: toma el último correo de un movimiento de Nequi (aunque sea viejo) y pregunta por él en el grupo. */
function prueba_ultimoNequi() {
  // Solo correos de plata (no avisos de inicio de sesión ni publicidad)
  const hilos = GmailApp.search('from:(notificaciones@nequi.com.co OR somos@nequi.com.co) ' +
    '(Recibiste OR Enviaste OR Pagaste OR "Pago exitoso")', 0, 1);
  if (!hilos.length) throw new Error('No hay correos de Nequi en este Gmail.');
  const msgs = hilos[0].getMessages();
  const m = msgs[msgs.length - 1];
  procesarAviso_({ id: m.getId() + '-prueba-' + Date.now(), texto: textoCorreo_(m), fuente: 'correo', prueba: true });
}

// ════════════════════ CICLO (cada minuto) ════════════════════

function ciclo() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    paso_('Telegram', revisarTelegram_);
    paso_('Celular', revisarCelular_);
    paso_('Correo', revisarCorreo_);
    paso_('Resultados', revisarResultados_);
  } finally {
    lock.releaseLock();
  }
}

function paso_(nombre, fn) {
  try { fn(); } catch (e) { console.error(nombre + ': ' + (e && e.stack || e)); }
}

// ════════════════════ 1a. AVISOS DEL CELULAR (MacroDroid) ════════════════════

/**
 * MacroDroid manda aquí cada notificación de Nequi (petición POST a la URL de la
 * aplicación web), con los campos: clave, titulo, texto.
 * Para que esto funcione: Implementar → Nueva implementación → Aplicación web
 * (Ejecutar como: yo · Quién tiene acceso: cualquier usuario).
 */
function doPost(e) {
  const p = (e && e.parameter) || {};
  let datos = p;
  if (e && e.postData && /json/i.test(e.postData.type || '')) {
    try { datos = Object.assign({}, p, JSON.parse(e.postData.contents)); } catch (err) {}
  }
  const clave = prop_('CLAVE_CELULAR');
  if (!clave || String(datos.clave || '') !== clave) return respuesta_('clave incorrecta');
  if (!prop_('INICIO_MS')) return respuesta_('bot sin activar');

  // Solo se guarda en la cola (rápido); el ciclo de cada minuto la procesa.
  colaCelular_().appendRow([new Date(), celda_(String(datos.titulo || '')), celda_(String(datos.texto || '')), '']);
  return respuesta_('ok');
}

/** Procesa las notificaciones del celular que llegaron a la cola. */
function revisarCelular_() {
  const hoja = colaCelular_();
  const v = hoja.getDataRange().getValues();
  // Última vez que se procesó cada notificación (por su contenido)
  const ultima = {};
  filasBot_(hojaBot_()).forEach(f => {
    if (f.fuente !== 'celular') return;
    const h = String(f.aviso_id).split('~')[0], t = new Date(f.recibido).getTime();
    if (!(ultima[h] > t)) ultima[h] = t;
  });
  for (let i = 1; i < v.length; i++) {
    if (v[i][3]) continue;                                   // ya procesada
    const recibido = v[i][0], titulo = String(v[i][1]), texto = String(v[i][2]);
    const h = 'CEL-' + Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, titulo + '|' + texto)).slice(0, 16);
    const t = new Date(recibido).getTime();
    try {
      // Si la MISMA notificación llega otra vez en menos de 3 minutos, es repetida (Nequi la actualizó).
      // Dos compras iguales en días u horas distintas sí se preguntan las dos.
      if (!(ultima[h] && Math.abs(t - ultima[h]) < 3 * 60000)) {
        ultima[h] = t;
        procesarAviso_({ id: h + '~' + t, fuente: 'celular', texto: ('Notificación del celular (app Nequi)\nTítulo: ' + titulo +
          '\nTexto: ' + texto + '\nRecibida: ' + recibido).slice(0, 3000) });
      }
      hoja.getRange(i + 1, 4).setValue('procesada ' + new Date().toLocaleString());
    } catch (e) {
      console.error('Celular fila ' + (i + 1) + ': ' + e);   // se reintenta en el siguiente minuto
    }
  }
}

function colaCelular_() {
  const libro = libro_();
  let h = libro.getSheetByName(CONFIG.HOJA_CELULAR);
  if (!h) { h = libro.insertSheet(CONFIG.HOJA_CELULAR); h.appendRow(['Recibida', 'Título', 'Texto', 'Procesada']); h.setFrozenRows(1); }
  return h;
}

function respuesta_(t) { return ContentService.createTextOutput(t); }

// ════════════════════ 1b. CORREO DE NEQUI ════════════════════

function revisarCorreo_() {
  const inicio = Number(prop_('INICIO_MS') || Date.now());
  const vistos = new Set(filasBot_(hojaBot_()).map(f => f.aviso_id));
  const etiqueta = GmailApp.getUserLabelByName(CONFIG.ETIQUETA_GMAIL) || GmailApp.createLabel(CONFIG.ETIQUETA_GMAIL);
  const hilos = GmailApp.search(CONFIG.BUSQUEDA_GMAIL, 0, 30);
  hilos.forEach(hilo => {
    hilo.getMessages().forEach(m => {
      if (vistos.has(m.getId())) return;
      if (m.getDate().getTime() < inicio) return;               // correos de antes de activar el bot
      if (!/(notificaciones|somos)@nequi\.com\.co/i.test(m.getFrom())) return;
      try {
        procesarAviso_({ id: m.getId(), texto: textoCorreo_(m), fuente: 'correo' });
        vistos.add(m.getId());
        hilo.addLabel(etiqueta);
      } catch (e) {
        console.error('Correo ' + m.getId() + ': ' + e);         // se reintenta en el siguiente minuto
      }
    });
  });
}

function textoCorreo_(m) {
  return ('Correo de Nequi\nAsunto: ' + m.getSubject() + '\nFecha del correo: ' + m.getDate() + '\n\n' +
          (m.getPlainBody() || htmlATexto_(m.getBody()))).slice(0, 6000);
}

// ════════════════════ 1c. PREGUNTAR EN EL GRUPO ════════════════════

function procesarAviso_(aviso) {
  const hoja = hojaBot_();
  const d = claude_(CONFIG.MODELO_LEER, SISTEMA_EXTRAER, aviso.texto, ESQUEMA_EXTRAER, 'low');
  const base = {
    aviso_id: aviso.id, recibido: new Date(), tipo: d.tipo, valor: d.valor, contraparte: d.contraparte,
    fecha: d.fecha, hora: d.hora, detalle: d.detalle, mensajes_bot: '', conversacion: '[]',
    bandeja_id: '', resumen: '', fuente: aviso.fuente,
  };
  if (!d.es_movimiento || !(d.valor > 0) || (d.tipo === 'entrada' && !CONFIG.PREGUNTAR_ENTRADAS)) {
    agregarFilaBot_(hoja, Object.assign(base, { estado: 'ignorado' }));
    return;
  }
  // ¿Ya llegó este mismo movimiento por el otro camino (celular / correo)?
  if (!aviso.prueba) {
    const ahora = Date.now();
    const gemelo = filasBot_(hoja).find(f =>
      (f.fuente === 'celular' || f.fuente === 'correo') && f.fuente !== aviso.fuente &&
      f.estado !== 'ignorado' && f.estado !== 'duplicado' &&
      f.tipo === d.tipo && Number(f.valor) === Number(d.valor) &&
      Math.abs(ahora - new Date(f.recibido).getTime()) < CONFIG.MINUTOS_DUPLICADO * 60000);
    if (gemelo) {
      agregarFilaBot_(hoja, Object.assign(base, { estado: 'duplicado', resumen: 'Igual a ' + gemelo.aviso_id }));
      return;
    }
  }
  const sale = d.tipo === 'salida';
  const msg = enviar_(
    (sale ? '💸 SALIÓ plata de Nequi' : '💰 ENTRÓ plata a Nequi') + (aviso.prueba ? ' (PRUEBA)' : '') + '\n\n' +
    '💵 ' + pesos_(d.valor) + '\n' +
    (sale ? '👤 Para: ' : '👤 De: ') + (d.contraparte || '—') + '\n' +
    (d.detalle ? 'ℹ️ ' + d.detalle + '\n' : '') +
    '📅 ' + fechaBonita_(d.fecha) + (d.hora ? ' · ' + d.hora : '') + '\n\n' +
    (sale ? '¿De qué fue?' : '¿De qué fue? (¿abono de qué pedido / cliente?)') + '\n' +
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
    if (!m || !(m.text || m.voice) || String(m.chat.id) !== String(prop_('TELEGRAM_CHAT_ID'))) return;
    try {
      atenderMensaje_(m);
    } catch (e) {
      console.error(e && e.stack || e);
      enviar_('⚠️ No pude procesar eso: ' + e.message + '\nIntenten responder otra vez.', m.message_id);
    }
  });
}

function atenderMensaje_(m) {
  const esVoz = !m.text;
  let texto = esVoz ? '' : m.text.trim();
  const hoja = hojaBot_();
  const pendientes = filasBot_(hoja).filter(f => f.estado === 'pendiente');

  if (/^\/pendientes/i.test(texto)) {
    enviar_(pendientes.length
      ? '⏳ Movimientos sin explicar: ' + pendientes.length + '. Les vuelvo a mandar cada uno para que respondan ahí.'
      : '✅ No hay movimientos pendientes.', m.message_id);
    pendientes.forEach(f => {
      const nuevo = enviar_('↩️ ' + pesos_(f.valor) + (f.tipo === 'salida' ? ' para ' : ' de ') + f.contraparte +
                            ' — ' + fechaBonita_(f.fecha) + ' ' + (f.hora || '') + '\n¿De qué fue?');
      actualizarFilaBot_(hoja, f, { mensajes_bot: f.mensajes_bot + ',' + nuevo.message_id });
    });
    return;
  }
  const soy = texto.match(/^\/soy(?:@\w+)?\s+(.*)$/i);
  if (soy) {
    const caja = /padre|papa|viejo/i.test(soy[1]) ? 'padre' : /hijo|fercho/i.test(soy[1]) ? 'hijo' : '';
    if (!caja) { enviar_('Escribe /soy padre o /soy hijo', m.message_id); return; }
    setProp_('CAJA_' + m.from.id, caja);
    enviar_('👍 Listo: lo que ' + m.from.first_name + ' anote en efectivo sale de la caja de Fermín ' + (caja === 'padre' ? 'Padre' : 'Hijo') + '.', m.message_id);
    return;
  }
  if (/^\/(start|ayuda|help)/i.test(texto)) {
    enviar_('Así funciono:\n' +
      '• Cuando entra o sale plata de Nequi, les pregunto aquí. Respondan a mi mensaje (mantener presionado → Responder).\n' +
      '• Para anotar algo en EFECTIVO, escríbanlo normal, ej.: "pagué 20 mil de gasolina en efectivo" o "me dieron 150 mil de abono del pedido de Juan".\n' +
      '• /soy padre o /soy hijo → para saber de qué caja de efectivo sale lo que cada uno anota.\n' +
      '• /pendientes → los movimientos que faltan por explicar.\n' +
      '• Pueden mandar notas de voz.', m.message_id);
    return;
  }
  if (texto.startsWith('/')) return;

  let fila = null;
  if (m.reply_to_message) {
    const id = String(m.reply_to_message.message_id);
    fila = pendientes.find(f => String(f.mensajes_bot).split(',').indexOf(id) >= 0);
    if (!fila) return; // respondieron a otro mensaje que no es un movimiento pendiente
  }

  if (esVoz) {
    texto = transcribir_(m.voice);
    if (!texto) { enviar_('🎤 No pude entender la nota de voz. ¿La pueden escribir?', m.message_id); return; }
  }
  const oido = esVoz ? '🎤 Entendí: "' + texto + '"\n' : '';

  const autor = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  const cajaAutor = prop_('CAJA_' + m.from.id) || '';
  let nuevo = false;
  if (!fila) {
    // Mensaje suelto (no es respuesta): puede ser un movimiento nuevo, por ejemplo en efectivo
    nuevo = true;
    fila = { aviso_id: 'MAN-' + m.chat.id + '-' + m.message_id, recibido: new Date(), tipo: '', valor: 0, contraparte: '',
             fecha: hoy_(), hora: '', detalle: '', mensajes_bot: String(m.message_id), estado: 'pendiente',
             conversacion: '[]', bandeja_id: '', resumen: '', fuente: 'manual' };
  }
  const conv = JSON.parse(fila.conversacion || '[]');
  conv.push({ de: autor + (cajaAutor ? ' (caja ' + cajaAutor + ')' : ''), texto: (esVoz ? '(nota de voz) ' : '') + texto });

  const r = claude_(CONFIG.MODELO_ENTENDER, SISTEMA_INTERPRETAR, contextoInterpretar_(fila, conv), ESQUEMA_INTERPRETAR, 'medium');

  if (r.accion === 'ignorar') {
    if (!nuevo) enviar_(oido + '🤔 No entendí. ¿De qué fue este movimiento?', m.message_id);
    return;                                  // charla normal del grupo: no se responde
  }
  if (nuevo) { agregarFilaBot_(hoja, fila); fila = filasBot_(hoja).pop(); }
  const esManual = fila.fuente === 'manual';
  if (esManual && r.valor > 0) actualizarFilaBot_(hoja, fila, { valor: r.valor, fecha: r.fecha || fila.fecha,
    tipo: ['ingreso', 'abono'].indexOf(r.tipo) >= 0 ? 'entrada' : 'salida', contraparte: r.nota || r.cliente || '' });

  if (r.accion === 'preguntar') {
    conv.push({ de: 'bot', texto: r.pregunta });
    const p = enviar_(oido + '🤔 ' + r.pregunta, m.message_id);
    actualizarFilaBot_(hoja, fila, { conversacion: JSON.stringify(conv), mensajes_bot: fila.mensajes_bot + ',' + p.message_id });
    return;
  }

  if (r.tipo === 'omitir') {
    actualizarFilaBot_(hoja, fila, { estado: 'omitido', conversacion: JSON.stringify(conv), resumen: r.resumen });
    enviar_(oido + '👌 No lo registro en la app: ' + r.resumen, m.message_id);
    return;
  }

  if (!(Number(fila.valor) > 0)) {
    const p = enviar_(oido + '🤔 ¿Cuánto fue?', m.message_id);
    actualizarFilaBot_(hoja, fila, { conversacion: JSON.stringify(conv), mensajes_bot: fila.mensajes_bot + ',' + p.message_id });
    return;
  }
  const idBandeja = (esManual ? '' : 'NEQ-') + fila.aviso_id;
  hojaBandeja_().appendRow([idBandeja, new Date(), r.tipo, r.pedido, r.cliente, Number(fila.valor),
                            fila.fecha, r.categoria, r.nota, '', '', '', '', '', r.caja].map(celda_));
  actualizarFilaBot_(hoja, fila, { estado: 'registrado', conversacion: JSON.stringify(conv), bandeja_id: idBandeja, resumen: r.resumen });
  enviar_(oido + '✅ Anotado: ' + r.resumen + '\n(Se registra en la app en cuanto alguien la abra.)', m.message_id);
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
      const conv = JSON.parse(f.conversacion || '[]').concat([{ de: 'app', texto: 'La app no lo pudo registrar: ' + b.resultado }]);
      const ids = String(f.mensajes_bot).split(',');
      const aviso = enviar_('⚠️ La app no pudo registrar ' + pesos_(f.valor) + ' (' + f.contraparte + '):\n' + b.resultado +
                            '\n\n↩️ Respondan a este mensaje con la corrección.', ids[0]);
      actualizarFilaBot_(hoja, f, { estado: 'pendiente', conversacion: JSON.stringify(conv),
                                    mensajes_bot: f.mensajes_bot + ',' + aviso.message_id });
    }
  });
}

// ════════════════════ CLAUDE ════════════════════

const SISTEMA_EXTRAER =
  'Extraes datos de avisos de Nequi (Colombia): correos o notificaciones del celular. Devuelve el movimiento de dinero que describe. ' +
  'tipo "salida" si la plata salió de la cuenta (envío a otra persona, envío Bre-B, pago con QR, compra con tarjeta, pago PSE, ' +
  'pago de factura, retiro en cajero o corresponsal), "entrada" si llegó (recibiste plata, recarga, depósito). ' +
  'valor en pesos como número entero (291.000 → 291000; $7.190,00 → 7190). ' +
  'contraparte: nombre de la persona, comercio o entidad (ej. "ANDERSON SANCHEZ", "TIENDAS ARA", "Recarga desde Bancolombia", "Retiro en cajero"). ' +
  'fecha en formato AAAA-MM-DD (si el aviso no la trae, usa la fecha en que se recibió); hora como aparece (ej. "6:17 pm") o "". ' +
  'detalle: dato útil corto (banco, llave, referencia, "pago con QR", "compra con tarjeta") o "". ' +
  'Si no es un movimiento de dinero ya realizado (publicidad, código de seguridad, recordatorio, saldo, intento fallido o rechazado), ' +
  'es_movimiento=false y los demás campos vacíos o 0.';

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
  'Socios: Fermín Padre (55%), Fermín Hijo (35%, también le dicen Fercho o Fermín Mauricio) y Catalina (10%). ' +
  'Trabajadoras: María y Angie. La cuenta Nequi es la "cuenta" de la empresa; además cada Fermín puede tener efectivo de la empresa ' +
  '(cajas "padre" e "hijo"). Fermín y su papá te explican por Telegram de qué fue un movimiento de Nequi. ' +
  'Tu trabajo: convertirlo en UN registro para la app FERPA, igual a como ellos lo registran (mira los ejemplos de la app).\n\n' +
  'Tipos de registro:\n' +
  '1. "gasto" (plata que SALE para la empresa): elige la categoría de la lista de la app, respetando mayúsculas y tildes ' +
  '(Tela, Insumos, Confección, Encomienda, Gasolina empresa, Plotter - ESS Colombia, DTF, Medias, Servicio Luz, etc.). ' +
  'Si es para un pedido, menciónalo en la nota. Solo inventa una categoría nueva si de verdad ninguna sirve.\n' +
  '2. Abono a un socio: cuando la plata es para un socio o para algo personal de un socio (retiro de ganancias, compra personal, ' +
  '"eso es de mi papá", "personal de Fercho"). Es tipo "gasto" con categoría "Abono socio", cliente "Fermín Padre", "Fermín Hijo" o ' +
  '"Catalina", y nota "Abono socio — <Socio> (<concepto>)". Si dicen "personal" sin decir de quién, pregunta de cuál socio.\n' +
  '3. Pago a trabajadora: tipo "gasto", categoría "Pago trabajadora", cliente "María" o "Angie", nota "Pago <nombre> — <detalle>".\n' +
  '4. "abono" (plata que ENTRA de un cliente para un pedido): pon el ID del pedido en "pedido" (ej. PED-012) y el cliente en "cliente". ' +
  'El valor no puede superar el saldo del pedido. Si hay varios pedidos posibles, pregunta cuál (muestra los IDs y clientes).\n' +
  '5. "ingreso": otra plata que ENTRA (depósito de efectivo de fuera, aporte, otro ingreso) con su categoría (ej. "Otro ingreso", "Pago pedido").\n' +
  '6. "traslado": plata que solo cambia de caja de la empresa, sin ganarse ni gastarse. Ej.: retiro en cajero para que un Fermín ' +
  'tenga efectivo de la empresa → caja "cuenta>padre" o "cuenta>hijo"; consignar efectivo de la empresa a Nequi → "padre>cuenta" o "hijo>cuenta". ' +
  'Usa el campo "caja" con "origen>destino". Si no sabes quién tiene el efectivo, pregunta.\n' +
  '7. "omitir": no se registra en la app (pasar plata entre cuentas propias que la app no lleva, devolución que se anula, error), ' +
  'solo si ellos lo dicen claramente.\n\n' +
  'Movimientos escritos a mano (no vienen de Nequi): a veces escriben en el grupo un movimiento en EFECTIVO ' +
  '(ej. "pagué 20 mil de gasolina en efectivo", "me dieron 150 mil de abono del pedido de Juan"). Entonces:\n' +
  '- Saca el valor (en pesos, número entero; "20 mil" → 20000) y la fecha (AAAA-MM-DD; hoy si no la dicen, ' +
  '"ayer" = el día anterior). Si falta el valor, pregunta.\n' +
  '- "caja": de qué efectivo sale o a cuál entra: "padre" o "hijo". Por defecto la caja de quien escribe (aparece entre paréntesis ' +
  'junto a su nombre); si no aparece y no lo dicen, pregunta si es el efectivo de Fermín Padre o de Fermín Hijo.\n' +
  '- Si dicen que fue por Nequi, recuerda que esos movimientos llegan solos al grupo: pregunta si es uno que no llegó, ' +
  'para no registrarlo dos veces; si es así, caja "cuenta".\n' +
  '- Si el mensaje no es un movimiento de plata (saludo, comentario, "gracias", "ok"), accion="ignorar".\n\n' +
  'Reglas:\n' +
  '- "caja" en movimientos de Nequi: vacío para gasto, ingreso y abono (sale o entra por la cuenta). En traslados va "origen>destino".\n' +
  '- "valor" y "fecha": en movimientos de Nequi pon 0 y "" (ya se saben); en los escritos a mano, el valor y la fecha.\n' +
  '- "nota": descripción corta al estilo de la app, por ejemplo "Tela — PORTOFINO", "Confección TEO — Teotiste Villabona", ' +
  '"Abono socio — Fermín Padre (mercado)", "Encomienda — Inter Rapidísimo".\n' +
  '- Si la respuesta es suficiente, accion="registrar" y "pregunta" vacía. Si falta algo importante o es ambigua, accion="preguntar" ' +
  'con UNA pregunta corta y concreta, con opciones si ayuda. No preguntes lo que ya sabes del aviso.\n' +
  '- Ten en cuenta toda la conversación: si el bot ya preguntó, la última respuesta contesta esa pregunta.\n' +
  '- "resumen": una línea para confirmar en el grupo, ej. "Gasto $20.000 · Tela · Tela — PORTOFINO" o "Abono socio $50.000 · Fermín Hijo".\n' +
  '- Campos que no aplican van como "".';

const ESQUEMA_INTERPRETAR = {
  type: 'object',
  properties: {
    accion: { type: 'string', enum: ['registrar', 'preguntar', 'ignorar'] },
    pregunta: { type: 'string' },
    tipo: { type: 'string', enum: ['gasto', 'ingreso', 'abono', 'traslado', 'omitir'] },
    pedido: { type: 'string' },
    cliente: { type: 'string' },
    categoria: { type: 'string' },
    nota: { type: 'string' },
    caja: { type: 'string' },
    valor: { type: 'number' },
    fecha: { type: 'string' },
    resumen: { type: 'string' },
  },
  required: ['accion', 'pregunta', 'tipo', 'pedido', 'cliente', 'categoria', 'nota', 'caja', 'valor', 'fecha', 'resumen'],
  additionalProperties: false,
};

function contextoInterpretar_(fila, conv) {
  const estado = leerEstadoApp_();
  const movs = estado.movimientos || [];
  // Por cada categoría: cuántas veces se usa y algunos ejemplos de descripción
  const cats = {};
  movs.forEach(x => {
    const k = (x.tipo === 'entrada' ? 'entrada' : 'salida') + ' · ' + x.cat;
    if (!cats[k]) cats[k] = { n: 0, ej: [] };
    cats[k].n++;
    if (x.desc && cats[k].ej.indexOf(x.desc) < 0 && cats[k].ej.length < 4) cats[k].ej.push(x.desc);
  });
  const categorias = Object.keys(cats).sort((a, b) => cats[b].n - cats[a].n)
    .map(k => k + ' (' + cats[k].n + '): ' + cats[k].ej.join(' ; '));
  const recientes = movs.slice(-15).map(x => x.fecha + ' | ' + x.tipo + ' | ' + x.cat + ' | ' + x.desc + ' | ' + x.valor);
  const pedidos = (estado.pedidos || [])
    .filter(p => (p.saldo || 0) > 0 && p.estado !== 'cancelado')
    .slice(-80)
    .map(p => p.id + ' | ' + p.cliente + ' | ' + (p.desc || p.tipo || '') + ' | total ' + p.total + ' | saldo ' + p.saldo);

  const general =
    '## Categorías de la app (tipo · categoría (veces usada): ejemplos de descripción)\n' + categorias.join('\n') + '\n\n' +
    '## Últimos movimientos registrados (fecha | tipo | categoría | descripción | valor)\n' + recientes.join('\n') + '\n\n' +
    '## Pedidos con saldo pendiente (id | cliente | descripción | total | saldo)\n' + (pedidos.join('\n') || '(ninguno)');
  if (fila.fuente === 'manual') {
    return '## Mensaje escrito a mano en el grupo (NO viene de Nequi)\nHoy es ' + hoy_() + '.\n' +
      (Number(fila.valor) > 0 ? 'Valor ya dicho: ' + pesos_(fila.valor) + ' · fecha ' + fila.fecha + '\n' : '') + '\n' +
      '## Conversación en el grupo (la última es la más reciente)\n' + conv.map(c => c.de + ': ' + c.texto).join('\n') + '\n\n' + general;
  }
  return '## Movimiento de Nequi\n' +
    'Tipo: ' + fila.tipo + ' (' + (fila.tipo === 'salida' ? 'salió plata' : 'entró plata') + ')\n' +
    'Valor: ' + pesos_(fila.valor) + '\n' +
    (fila.tipo === 'salida' ? 'Para: ' : 'De: ') + fila.contraparte + '\n' +
    'Detalle: ' + (fila.detalle || '—') + '\n' +
    'Fecha: ' + fila.fecha + ' ' + (fila.hora || '') + '\n\n' +
    '## Conversación en el grupo (la última es la más reciente)\n' +
    conv.map(c => c.de + ': ' + c.texto).join('\n') + '\n\n' + general;
}

function claude_(modelo, sistema, usuario, esquema, effort) {
  const key = prop_('ANTHROPIC_API_KEY');
  if (!key) throw new Error('Falta ANTHROPIC_API_KEY en Propiedades del script');
  const body = {
    model: modelo,
    max_tokens: 16000,
    system: sistema,
    messages: [{ role: 'user', content: usuario }],
    output_config: { effort: effort, format: { type: 'json_schema', schema: esquema } },
  };
  // Si Claude rechaza el mensaje, otro modelo lo intenta (Haiku no tiene esta opción)
  const conRespaldo = modelo.indexOf('haiku') < 0;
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

// ════════════════════ NOTAS DE VOZ ════════════════════

/**
 * Claude no recibe audio: la nota de voz se convierte en texto con Google
 * Speech-to-Text (los primeros 60 minutos al mes son gratis) y ese texto se le pasa a Claude.
 * Necesita la propiedad GOOGLE_SPEECH_KEY. Notas de hasta 1 minuto.
 */
function transcribir_(voz) {
  const clave = prop_('GOOGLE_SPEECH_KEY');
  if (!clave) throw new Error('Las notas de voz no están configuradas (falta GOOGLE_SPEECH_KEY). Por ahora escriban la respuesta');
  if ((voz.duration || 0) > 59) throw new Error('La nota de voz dura más de 1 minuto. Manden una más corta o escriban');
  const archivo = tg_('getFile', { file_id: voz.file_id });
  const audio = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + archivo.file_path).getBlob().getBytes();
  const r = UrlFetchApp.fetch('https://speech.googleapis.com/v1/speech:recognize?key=' + encodeURIComponent(clave), {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      config: {
        encoding: 'OGG_OPUS', sampleRateHertz: 48000, languageCode: 'es-CO',
        enableAutomaticPunctuation: true,
        // Palabras que usan seguido, para que las reconozca mejor
        speechContexts: [{ phrases: ['Fercho', 'Fermín Padre', 'Fermín Hijo', 'abono socio', 'Portofino', 'pedido', 'Nequi', 'Angie', 'María', 'Teotiste', 'plotter', 'DTF'] }],
      },
      audio: { content: Utilities.base64Encode(audio) },
    }),
  });
  const j = JSON.parse(r.getContentText());
  if (r.getResponseCode() !== 200) throw new Error('Google Speech ' + r.getResponseCode() + ': ' + ((j.error && j.error.message) || '').slice(0, 200));
  return (j.results || []).map(x => x.alternatives && x.alternatives[0] ? x.alternatives[0].transcript : '').join(' ').trim();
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

function hoy_() { return Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd'); }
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
