import express from 'express'
import logger from 'morgan';

import { Server } from 'socket.io'
import { createServer } from 'node:http'
import cors from 'cors'
import dgram from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { appendFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const port = process.env.PORT ?? 3000
// tiempo máximo sin recibir peticiones de la base física antes de considerarla desconectada
const BASE_TIMEOUT_MS = 5000

// Bitácora continua en disco: cada evento que registra Control se agrega
// como una línea JSON a bitacoras/<sesion>.jsonl. Así, si el navegador se
// cierra o se cuelga a mitad de sesión, lo registrado hasta ese momento no
// se pierde (antes solo existía en memoria hasta exportar el CSV). Son datos
// de participantes: la carpeta está en .gitignore.
// BITACORAS_DIR permite apuntar a otra carpeta (las pruebas usan una temporal).
const DIR_BITACORAS = process.env.BITACORAS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bitacoras')
let colaDisco = Promise.resolve()
function guardarEnDisco(sesion, registro) {
  const nombre = String(sesion || 'sin_sesion').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80)
  const linea = JSON.stringify({ tsBackend: Date.now(), ...registro }) + '\n'
  // En serie: las líneas quedan en el orden en que llegaron.
  colaDisco = colaDisco
    .then(() => mkdir(DIR_BITACORAS, { recursive: true }))
    .then(() => appendFile(path.join(DIR_BITACORAS, `${nombre}.jsonl`), linea, 'utf8'))
    .catch(err => console.error('No se pudo guardar la bitácora en disco:', err.message))
}

// Marcadores para el EEG por UDP (opcional, apagado por defecto). Si se
// define OPENBCI_MARCADORES=host:puerto (p. ej. el puerto UDP del widget de
// marcadores del OpenBCI GUI, si la versión instalada lo tiene), cada
// marcador se manda también como texto con su código numérico. La sincronización principal NO depende de esto: se hace
// después por la hora del reloj (columna Timestamp del archivo de OpenBCI),
// ver la herramienta de alineación EEG (no incluida en esta versión pública).
const destinoMarcadores = (() => {
  const v = process.env.OPENBCI_MARCADORES
  if (!v) return null
  const [host, puerto] = v.split(':')
  const port = Number(puerto)
  return host && port ? { host, port } : null
})()
const udpMarcadores = destinoMarcadores ? dgram.createSocket('udp4') : null
// Con dos ventanas de Control abiertas cada marcador llega dos veces: al OpenBCI
// GUI se le manda uno solo (el mismo código, de la misma sesión, a menos de 250 ms).
// El archivo en disco conserva las dos copias, con su `instancia`, para que se vea.
const ultimosUdp = new Map()
function marcadorUdpRepetido(data) {
  const clave = `${data.sesion}|${data.marcador.codigo}|${data.marcador.intentoNum ?? ''}`
  const ahora = data.marcador.tsMs ?? Date.now()
  const antes = ultimosUdp.get(clave)
  ultimosUdp.set(clave, { ts: ahora, instancia: data.instancia })
  // Solo es el mismo hecho si lo escribe OTRA ventana: dos marcadores seguidos de
  // la misma ventana (dos fallas seguidas) son hechos distintos.
  return antes !== undefined && Math.abs(ahora - antes.ts) < 250 && antes.instancia !== data.instancia
}

const app = express();
const server = createServer(app)
const io = new Server(server, {
  cors: {
    origin: '*', // Permitir acceso desde cualquier origen
    methods: ['GET', 'POST']
  }
});

app.use(express.json())
app.use(logger('dev'))
app.use(cors())

// ── Órdenes para el maestro, con confirmación (T-014, 2026-11-23) ──
// Antes (T-013, Parte A, reproducido) /api/obtenerComando VACIABA la cola antes
// de responder: si la respuesta llegaba cortada o el maestro no la procesaba,
// la orden (color, señal PPA, efecto) se perdía sin aviso.
// Protocolo nuevo, compatible hacia atrás:
//  - Cada orden recibe un `oid` creciente (1, 2, 3…) y queda PENDIENTE hasta que
//    el maestro confirme con `ack` = último oid aplicado (GET siguiente, o POST de
//    posiciones). Las no confirmadas se reenvían en cada GET con el MISMO oid; el
//    maestro es idempotente (no repite lo ya aplicado: oid <= su último oid).
//  - `ack` va acompañado de `e`, la época de este backend (la respuesta la trae):
//    si el backend se reinicia, sus oid vuelven a 1 y el ack viejo no vale (e no
//    coincide → ack efectivo 0). Un maestro nuevo (arranque nuevo) manda ack=0.
//  - Sin el parámetro `ack` (maestro v3, o v4 anterior a T-014) se conserva el
//    comportamiento de siempre: se drena todo y las órdenes salen sin oid.
//  - Acotado: lote máximo por GET; si hay más de COLAPSO_UMBRAL pendientes se
//    colapsan las reemplazables (se conserva la última por cubo y tipo); tope duro.
//  - Una orden enviada y no confirmada tras ORDEN_MAX_REENVIOS envíos o
//    ORDEN_MAX_EDAD_MS desde el primero se registra como `orden_no_confirmada`
//    en la bitácora de enlace y se retira: nunca desaparece en silencio.
const LOTE_MAX = 16
const COLAPSO_UMBRAL = 32
const PENDIENTES_MAX = 500
const ORDEN_MAX_REENVIOS = Number(process.env.ORDEN_MAX_REENVIOS) || 10
const ORDEN_MAX_EDAD_MS = Number(process.env.ORDEN_MAX_EDAD_MS) || 30000
const EPOCA = Date.now()
let ordenes = []        // { oid, cmd, t, envios, primero }
let ultimoOid = 0
const contOrdenes = { emitidas: 0, confirmadas: 0, reenviadas: 0, colapsadas: 0, noConfirmadas: 0 }
let comandoGlobal = null;

// Espera de cada orden en la cola hasta que el maestro la recoge por primera vez
// (/api/obtenerComando). Sumada a la mitad del eco maestro↔cubo (PG/PO,
// telemetría de cada cubo) da la latencia de la orden hasta el cubo, el
// sentido inverso al de la prueba de banco cubo→pantalla. Se guarda en
// bitacoras/latencias-orden.jsonl y se resume en /api/latenciasOrden.
const latenciasOrden = []
function claveOrden(c) {
  if (!c || typeof c !== 'object') return null
  if (c.mensaje != null) return `m:${c.mensaje}`
  return `${c.efecto != null ? 'ef' : 'es'}:${c.id ?? '*'}`
}
function retirarNoConfirmada(o, motivo, ahora) {
  contOrdenes.noConfirmadas++
  guardarEnDisco('enlace', { registro: 'orden_no_confirmada', oid: o.oid, motivo, envios: o.envios,
    edadMs: ahora - (o.primero ?? o.t), orden: o.cmd })
  console.log(`Orden ${o.oid} no confirmada (${motivo}, ${o.envios} envíos): retirada`)
}
function encolar(cmd) {
  ordenes.push({ oid: ++ultimoOid, cmd, t: Date.now(), envios: 0, primero: null })
  if (ordenes.length > COLAPSO_UMBRAL) {
    // Reemplazables: de cada (cubo, tipo) solo la última; el orden se conserva.
    const vistas = new Set(), conservar = new Array(ordenes.length).fill(true)
    for (let i = ordenes.length - 1; i >= 0; i--) {
      const k = claveOrden(ordenes[i].cmd)
      if (k === null) continue
      if (vistas.has(k)) { conservar[i] = false; contOrdenes.colapsadas++ } else vistas.add(k)
    }
    ordenes = ordenes.filter((_, i) => conservar[i])
  }
  while (ordenes.length > PENDIENTES_MAX) retirarNoConfirmada(ordenes.shift(), 'desborde', Date.now())
}
// El maestro confirma: se retiran las órdenes con oid <= ack. Un ack duplicado
// o viejo no retira nada; uno de otra época (backend reiniciado) vale 0.
function aplicarAck(ack, epoca) {
  const ackEf = Number(epoca) === EPOCA ? Math.min(ack, ultimoOid) : 0
  const n = ordenes.length
  ordenes = ordenes.filter(o => o.oid > ackEf)
  contOrdenes.confirmadas += n - ordenes.length
}

let lastBaseSeen = 0;
let baseConnected = false;
let esclavosConectados = [];
// Telemetría de cada cubo (batería, señal WiFi, motivo del último reinicio,
// tiempo encendido), tal como la reenvía el maestro cada pocos segundos.
let telemetriaCubos = [];
// Último estado del tablero reportado por el maestro. Una pestaña que se
// conecta (o recarga) lo recibe de inmediato, en vez de suponer el orden
// inicial — antes de esto el frontend arrancaba siempre con [1..5,0,6..10]
// aunque los cubos estuvieran en desorden.
let ultimasPosiciones = null;

// ── Integridad de las publicaciones del maestro y reloj común (2026-11-21) ──
// Con Maestro_v4, cada publicación de posiciones trae `arranque` (aleatorio
// en cada encendido) y `seq` (1, 2, 3…). Aquí se descartan las copias de un
// reintento, se cuentan las que faltan (saltos de secuencia) y las que llegan
// tarde, y se detecta un reinicio del maestro. Sin esos campos (firmware v3)
// todo funciona como antes. Hallazgo que lo motiva: T-001 (Codex) mostró que
// una copia repetida sumaba 2 movimientos y duplicaba marcadores EEG.
const enlaces = new Map() // arranque -> estado
let arranqueVigente = null
// Un arranque reemplazado por otro queda retirado para siempre: sus mensajes
// atrasados no vuelven a declararlo vigente, no se llevan órdenes de la cola
// ni mueven el tablero (bloqueante hallado por Codex en T-003).
const retirados = new Set()
function estadoEnlace(arranque) {
  let e = enlaces.get(arranque)
  if (!e) {
    // huecos: intervalos [desde, hasta] de secuencias que faltan (saltos). Una
    // publicación con seq <= ultimoSeq solo es «tardía» si cae en un hueco; si
    // no, es una copia. Corrección T-003: la FIFO de 512 vistos expulsaba
    // números ya vistos y una tardía podía descontar un hueco ajeno.
    e = { arranque, desde: Date.now(), primerSeq: null, ultimoSeq: null, huecos: [],
          recibidos: 0, duplicados: 0, perdidos: 0, tardios: 0, sinClasificar: 0, huecosRecortados: 0, limiteHistoria: 0,
          fallosMaestro: 0, descartesCola: 0, reloj: [] }
    enlaces.set(arranque, e)
    if (enlaces.size > 20) enlaces.delete(enlaces.keys().next().value)
  }
  return e
}
// Devuelve true si el arranque es el vigente (o pasa a serlo) y false si está
// retirado: en ese caso quien llama descarta el mensaje.
function registrarArranque(arranque) {
  if (arranqueVigente === arranque) return true
  if (retirados.has(arranque)) return false
  const anterior = arranqueVigente
  arranqueVigente = arranque
  if (anterior !== null) {
    retirados.add(anterior)
    // El tablero, la lista de cubos y su telemetría eran del maestro anterior:
    // ya no valen (T-004: con la lista vieja, Control identificaba antes de que
    // volvieran los cubos del maestro nuevo).
    ultimasPosiciones = null
    esclavosConectados = []
    telemetriaCubos = []
    io.emit('esclavosConectados', { esclavos: [], telemetria: [], tsBackend: Date.now() })
    console.log(`Maestro reiniciado (arranque ${anterior} -> ${arranque})`)
    io.emit('maestroReiniciado', { anterior, arranque, tsBackend: Date.now() })
    guardarEnDisco('enlace', { registro: 'maestro_reiniciado', anterior, arranque })
  }
  return true
}
function resumenEnlace(e) {
  const reloj = relojDe(e)
  return { arranque: e.arranque, recibidos: e.recibidos, duplicados: e.duplicados, perdidos: e.perdidos,
           tardios: e.tardios, sinClasificar: e.sinClasificar, huecosRecortados: e.huecosRecortados,
           fallosMaestro: e.fallosMaestro, descartesCola: e.descartesCola, ultimoSeq: e.ultimoSeq,
           relojDesfaseMs: reloj?.desfase ?? null, relojErrorMs: reloj?.error ?? null }
}

// Reloj común (estilo NTP). Cada consulta del maestro v4 trae el intercambio
// ANTERIOR completo: t0 (salida) y t1 (llegada de la respuesta) en el reloj
// del maestro, y s, la hora del backend que iba en esa respuesta. El desfase
// verdadero queda entre s − t1 y s − t0; se usa la muestra más estrecha de los
// últimos 30 s (filtrada al LEER, para no usar muestras viejas si dejan de
// llegar) y el error informado es la mitad de su ancho. Corrección T-003: antes
// se usaba la llegada − t, que incluye la demora de ida, y un error de r/2 de
// otro intercambio (podía informar 1 ms con 400 ms de error real).
const RELOJ_VENTANA_MS = 30000
function muestraReloj(e, t0, t1, sBackend) {
  const ahora = Date.now()
  if (!(t1 >= t0) || !(sBackend <= ahora) || ahora - sBackend > 60000) return
  e.reloj.push({ s: sBackend, lo: sBackend - t1, hi: sBackend - t0 })
  while (e.reloj.length && ahora - e.reloj[0].s > RELOJ_VENTANA_MS) e.reloj.shift()
}
function relojDe(e) {
  const ahora = Date.now()
  // Vigencia contada desde s, cuando ocurrió el intercambio en el reloj del
  // backend: una muestra que llega tarde no gana vigencia (T-004).
  const vigentes = e.reloj.filter(m => ahora >= m.s && ahora - m.s <= RELOJ_VENTANA_MS)
  if (!vigentes.length) return null
  let mejor = vigentes[0]
  for (const m of vigentes) if (m.hi - m.lo < mejor.hi - mejor.lo) mejor = m
  return { desfase: Math.round((mejor.lo + mejor.hi) / 2), error: Math.ceil((mejor.hi - mejor.lo) / 2), muestras: vigentes.length }
}

// se llama cada vez que la base física hace una petición a la API
function markBaseActivity() {
  lastBaseSeen = Date.now();
  if (!baseConnected) {
    baseConnected = true;
    io.emit('baseStatus', { connected: true });
    console.log('Base física conectada');
  }
}

setInterval(() => {
  if (baseConnected && Date.now() - lastBaseSeen > BASE_TIMEOUT_MS) {
    baseConnected = false;
    io.emit('baseStatus', { connected: false });
    console.log('Base física desconectada');
  }
}, 1000);

io.on("connection", (socket) => {
  socket.emit('baseStatus', { connected: baseConnected });
  if (arranqueVigente !== null) socket.emit('arranqueVigente', { arranque: arranqueVigente });
  socket.emit('esclavosConectados', { esclavos: esclavosConectados, telemetria: telemetriaCubos });
  if (ultimasPosiciones) socket.emit('actualizarPosiciones', { ...ultimasPosiciones, origen: 'cache' });

  // El frontend pide el estado vigente (al cargar): se le manda lo que haya
  // en caché y se le pide al maestro que lo reporte de nuevo, por si el
  // backend se reinició y la caché quedó vacía o vieja.
  socket.on("solicitarEstado", () => {
    // También el estado de conexión: el socket del frontend se conecta al
    // cargar la app, ANTES de que Control se monte (tras la pantalla de
    // perfiles), así que los avisos que llegan al conectar se perdían y
    // Control quedaba mostrando "Desconectado" con la base activa.
    socket.emit('baseStatus', { connected: baseConnected });
    if (arranqueVigente !== null) socket.emit('arranqueVigente', { arranque: arranqueVigente });
    socket.emit('esclavosConectados', { esclavos: esclavosConectados, telemetria: telemetriaCubos });
    if (ultimasPosiciones) socket.emit('actualizarPosiciones', { ...ultimasPosiciones, origen: 'cache' });
    encolar({ mensaje: "reportarPosiciones" });
  });

  // Ronda de identificación real (cada cubo baja su pin de presencia por
  // turnos, ver Maestro_v3.ino/identificarCubos).
  socket.on("identificarCubos", () => {
    console.log("Identificación de cubos solicitada desde el front");
    encolar({ mensaje: "identificar" });
  });

  socket.on("comandoCubo", (data) => {
    console.log("Cubo a modificar enviado desde el front:", data);
    encolar(data);
  });

  socket.on("restaurarCubos", (data) => {
    console.log("Restaurar cubos solicitado desde el front:", data);
    encolar({ mensaje: "restaurar" });
  });

  // Un evento de bitácora de Control → una línea en disco (y, si es un
  // marcador para el EEG y hay destino UDP configurado, también al OpenBCI GUI).
  socket.on("bitacoraEvento", (data) => {
    if (!data || typeof data !== 'object') return
    guardarEnDisco(data.sesion, data)
    if (udpMarcadores && data.marcador?.codigo != null && !marcadorUdpRepetido(data)) {
      const tsEnvio = Date.now()
      udpMarcadores.send(Buffer.from(String(data.marcador.codigo)), destinoMarcadores.port, destinoMarcadores.host)
      // Nivel 1 de sincronización (ver la herramienta de alineación EEG (no incluida en esta versión pública)): se anota
      // cuándo salió el datagrama. Comparado con la hora que el GUI graba para ese
      // marcador, la diferencia mide el retraso del tramo navegador → backend → GUI.
      guardarEnDisco(data.sesion, { registro: 'marcador_udp', codigo: data.marcador.codigo, tsMs: data.marcador.tsMs, tsEnvio })
    }
  });

  socket.on("comandoGlobal", (data) => {
    console.log("Comando global recibido:", data);
    comandoGlobal = data;
  });
});


app.get('/', (req, res) => {
  markBaseActivity();
  res.send('<h1>Hola mundo!</h1>')
})


app.get("/api/obtenerComando", (req, res) => {
  // Maestro v4: un arranque retirado no se lleva órdenes; el vigente aporta
  // su muestra de reloj y sus contadores.
  const a = Number(req.query.a)
  if (Number.isFinite(a) && a > 0) {
    if (!registrarArranque(a)) return res.json({ comandos: [], s: Date.now() })  // sin markBaseActivity
    const e = estadoEnlace(a)
    const t0 = Number(req.query.t0), t1 = Number(req.query.t1), sB = Number(req.query.s)
    if ([t0, t1, sB].every(Number.isFinite)) muestraReloj(e, t0, t1, sB)
    const f = Number(req.query.f), q = Number(req.query.q)
    if (Number.isSafeInteger(f) && f >= 0) e.fallosMaestro = Math.max(e.fallosMaestro, f)
    if (Number.isSafeInteger(q) && q >= 0) e.descartesCola = Math.max(e.descartesCola, q)
  }
  markBaseActivity();
  const ahora = Date.now();
  const ack = Number(req.query.ack)
  if (req.query.ack === undefined || !Number.isSafeInteger(ack) || ack < 0) {
    // Maestro v3 (sin ack): comportamiento de siempre, se drena todo, sin oid.
    const lote = ordenes
    ordenes = []
    lote.forEach(o => registrarEspera(o, ahora))
    return res.json({ comandos: lote.map(o => o.cmd), s: Date.now() })
  }
  aplicarAck(ack, req.query.e)
  // Las enviadas que siguen sin confirmar demasiado tiempo/veces se registran y retiran.
  ordenes = ordenes.filter(o => {
    if (o.envios === 0) return true
    const motivo = o.envios >= ORDEN_MAX_REENVIOS ? 'reenvios' : (ahora - o.primero > ORDEN_MAX_EDAD_MS ? 'tiempo' : null)
    if (motivo === null) return true
    retirarNoConfirmada(o, motivo, ahora)
    return false
  })
  const lote = ordenes.slice(0, LOTE_MAX)
  for (const o of lote) {
    if (o.envios === 0) { o.primero = ahora; registrarEspera(o, ahora) } else contOrdenes.reenviadas++
    o.envios++
  }
  // s: hora del backend, para que el maestro cierre el intercambio del reloj común.
  // e: época de este backend (el maestro la devuelve junto con su ack).
  res.json({ comandos: lote.map(o => ({ ...(typeof o.cmd === 'object' && o.cmd ? o.cmd : {}), oid: o.oid })), s: Date.now(), e: EPOCA });
});

function registrarEspera(o, ahora) {
  contOrdenes.emitidas++
  const c = o.cmd
  const esperaMs = ahora - o.t;
  const tipo = c?.efecto != null ? `EF=${c.efecto}` : c?.mensaje ?? (c?.color ? 'M=' : 'otro');
  latenciasOrden.push(esperaMs);
  if (latenciasOrden.length > 2000) latenciasOrden.shift();
  guardarEnDisco('latencias-orden', { tipo, cubo: c?.id ?? null, esperaColaMs: esperaMs, oid: o.oid });
}

// Resumen de la espera en cola (ms) de las últimas órdenes entregadas.
app.get("/api/latenciasOrden", (req, res) => {
  const xs = [...latenciasOrden].sort((a, b) => a - b);
  const q = (p) => xs.length ? xs[Math.min(xs.length - 1, Math.ceil(p * xs.length) - 1)] : null;
  res.json({
    n: xs.length, medianaMs: q(0.5), p90Ms: q(0.9), p95Ms: q(0.95), maxMs: xs.length ? xs[xs.length - 1] : null,
    nota: 'Espera en cola hasta que el maestro recoge la orden. Latencia orden→cubo ≈ esta espera + RTT/2 del eco PG/PO de cada cubo.',
  });
});

app.get("/api/obtenerComandoGlobal", (req, res) => {
  markBaseActivity();
  if (comandoGlobal) {
    res.json(comandoGlobal);
    comandoGlobal = null;
  } else {
    res.json({ mensaje: "sin_comando" });
  }
});

app.post('/api/esclavosConectados', (req, res) => {
  const arrEsc = Number(req.body?.arranque)
  if (Number.isFinite(arrEsc) && arrEsc > 0 && !registrarArranque(arrEsc)) {
    return res.status(200).json({ mensaje: 'Arranque retirado: no se aplica' })
  }
  markBaseActivity();
  const antes = esclavosConectados.join(',');
  esclavosConectados = req.body.esclavos ?? [];
  telemetriaCubos = Array.isArray(req.body.telemetria) ? req.body.telemetria : [];
  io.emit('esclavosConectados', { esclavos: esclavosConectados, telemetria: telemetriaCubos, tsBackend: Date.now() });
  // Este reporte llega cada pocos segundos: solo se anota cuando cambia.
  if (esclavosConectados.join(',') !== antes) console.log(`Esclavos conectados: [${esclavosConectados.join(',')}]`);
  res.status(200).json({ mensaje: 'OK' });
});

// Estado del enlace con el maestro: copias, faltantes, tardías y reloj.
app.get('/api/enlace', (req, res) => {
  res.json({ vigente: arranqueVigente, enlaces: [...enlaces.values()].map(resumenEnlace),
    ordenes: { pendientes: ordenes.length, ultimoOid, epoca: EPOCA, ...contOrdenes } })
})

app.post('/api/posiciones', (req, res) => {
  // Maestro v4: integridad por (arranque, seq). Compatibilidad con el v3 solo
  // si no viene NINGUNO de los dos campos; si vienen y son inválidos, no se aplica.
  const traeArranque = req.body?.arranque !== undefined, traeSeq = req.body?.seq !== undefined
  const arranque = Number(req.body?.arranque), seq = Number(req.body?.seq)
  let enlace = null, faltanEnSalto = 0
  if ((traeArranque || traeSeq) && !(Number.isFinite(arranque) && arranque > 0 && Number.isSafeInteger(seq) && seq > 0)) {
    return res.status(400).json({ mensaje: 'arranque/seq inválidos' })
  }
  if (traeArranque && traeSeq) {
    if (!registrarArranque(arranque)) {
      guardarEnDisco('enlace', { registro: 'arranque_retirado', arranque, seq })
      return res.status(200).json({ mensaje: 'Arranque retirado: no se aplica', seq })
    }
    markBaseActivity();
    const e = estadoEnlace(arranque)
    // El maestro también puede confirmar sus órdenes en el POST de posiciones.
    if (Number.isSafeInteger(Number(req.body.ack)) && Number(req.body.ack) >= 0 && req.body.ack !== null) aplicarAck(Number(req.body.ack), req.body.e)
    const f = Number(req.body.fallos)
    if (Number.isSafeInteger(f) && f >= 0) e.fallosMaestro = Math.max(e.fallosMaestro, f)
    if (e.ultimoSeq !== null && seq <= e.ultimoSeq) {
      const i = e.huecos.findIndex(([lo, hi]) => lo <= seq && seq <= hi)
      // Anterior a la primera secuencia vista, o a los huecos que ya no se
      // guardan: no se sabe si es copia o tardía (T-004).
      const sinHistoria = seq < e.primerSeq || (e.huecosRecortados > 0 && seq < e.limiteHistoria)
      if (i < 0 && sinHistoria) {
        e.sinClasificar++
        guardarEnDisco('enlace', { registro: 'sin_clasificar', arranque, seq })
        return res.status(200).json({ mensaje: 'Sin clasificar: anterior a la historia guardada', seq })
      }
      if (i < 0) {
        e.duplicados++
        guardarEnDisco('enlace', { registro: 'duplicado', arranque, seq, intento: req.body.intento ?? null })
        return res.status(200).json({ mensaje: 'Duplicado: ya recibido', seq })
      }
      // Tardía: llegó una publicación que faltaba, pero el tablero ya avanzó
      // con otra posterior; no se aplica (lo haría retroceder) y queda su
      // contenido en el registro, para saber qué jugada no pasó por el juego.
      const [lo, hi] = e.huecos[i]
      e.huecos.splice(i, 1, ...[[lo, seq - 1], [seq + 1, hi]].filter(([x, y]) => x <= y))
      e.tardios++
      e.perdidos--
      guardarEnDisco('enlace', { registro: 'tardio', arranque, seq, ultimoSeq: e.ultimoSeq,
        origen: req.body.origen ?? null, tMaestro: req.body.tMaestro ?? null,
        posiciones: req.body.posiciones ?? null, presencia: req.body.presencia ?? null })
      return res.status(200).json({ mensaje: 'Tardío: no se aplica', seq })
    }
    if (e.ultimoSeq !== null && seq > e.ultimoSeq + 1) {
      faltanEnSalto = seq - e.ultimoSeq - 1
      e.perdidos += faltanEnSalto
      e.huecos.push([e.ultimoSeq + 1, seq - 1])
      if (e.huecos.length > 5000) {
        // Muchísimos huecos: se olvida el más antiguo, pero se deja constancia
        // de que lo anterior ya no se puede clasificar.
        const [, hi] = e.huecos.shift()
        e.huecosRecortados++
        e.limiteHistoria = hi + 1
      }
      guardarEnDisco('enlace', { registro: 'faltantes', arranque, desde: e.ultimoSeq + 1, hasta: seq - 1, faltan: faltanEnSalto })
    }
    if (e.primerSeq === null) e.primerSeq = seq
    e.ultimoSeq = seq
    e.recibidos++
    enlace = e
  } else {
    markBaseActivity();
  }
  // tsBackend: hora de llegada al backend. Con edadMs (cuánto esperó el
  // evento en el maestro) y rttMs (lo que tardó el POST anterior), el
  // frontend estima la latencia completa y la hora real de cada jugada.
  // Con el reloj común (v4) se añade tFisico: la hora de la detección en el
  // reloj del PC, y su error estimado.
  const posiciones = { ...req.body, tsBackend: Date.now() };
  if (enlace) {
    posiciones.enlace = { ...resumenEnlace(enlace), faltanEnSalto }
    const reloj = relojDe(enlace)
    const tMaestro = Number(req.body.tMaestro)
    if (reloj && Number.isFinite(tMaestro)) {
      const tFisico = tMaestro + reloj.desfase
      // Una detección no puede ser posterior a su llegada: si lo fuera, el
      // reloj no es fiable y no se informa (corrección T-003).
      if (tFisico <= posiciones.tsBackend) {
        posiciones.tFisico = tFisico
        posiciones.relojErrorMs = reloj.error
      }
    }
  }
  console.log('Posiciones recibidas:')
  console.log(posiciones)
  if (Array.isArray(posiciones?.posiciones)) {
    ultimasPosiciones = { posiciones: posiciones.posiciones }
    if (Array.isArray(posiciones.presencia)) ultimasPosiciones.presencia = posiciones.presencia
  }

  io.emit('actualizarPosiciones', posiciones)

  res.status(200).json({ mensaje: 'Posiciones actualizadas' });

})


server.listen(port, () => {
  // Para las pruebas (PORT=0 elige un puerto libre): se avisa cuál quedó.
  process.send?.({ puerto: server.address().port })
  console.log('Servidor corriendo en el puerto: ', port)
  console.log(`Dirección del servidor -> localhost:${port}`)
})

// --- Auto-descubrimiento UDP para el ESP32 Maestro ---
function getLocalIP() {
  const ifaces = networkInterfaces()
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address
      }
    }
  }
  return '127.0.0.1'
}

const udpServer = dgram.createSocket('udp4')

udpServer.on('message', (msg, rinfo) => {
  if (msg.toString().trim() === 'CUBOS_DISCOVER') {
    const myIP = getLocalIP()
    const reply = Buffer.from(`CUBOS_BACKEND:${myIP}`)
    udpServer.send(reply, rinfo.port, rinfo.address, () => {
      console.log(`[UDP] ESP32 en ${rinfo.address} descubrió este backend -> ${myIP}`)
    })
  }
})

// DESACTIVAR_DESCUBRIMIENTO=1 (pruebas): no se abre el puerto UDP 4210, que
// puede estar ocupado por el backend real.
if (process.env.DESACTIVAR_DESCUBRIMIENTO !== '1') udpServer.bind(4210, () => {
  console.log(`[UDP] Escuchando descubrimiento en puerto 4210 | IP: ${getLocalIP()}`)
})