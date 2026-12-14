import { RITMO_NOTAS, RITMO_TRAMOS, RITMO_ACTUAR_PASO_MS, duracionSenalMs } from '../ppa/ritmoPpa'

// Un solo AudioContext para toda la aplicación. Antes cada tono creaba uno
// nuevo y nunca lo cerraba: en una sesión larga (cada movimiento, error y señal
// suena) se acumulaban cientos hasta que el navegador dejaba de responder.
let sharedCtx: AudioContext | null = null
function getCtx(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new AudioContext()
  if (sharedCtx.state === 'suspended') void sharedCtx.resume()
  return sharedCtx
}
/** El mismo contexto para otros sonidos de la app (p. ej. el encaje de los cubos). */
export const audioCompartido = getCtx

export function playTone(freq: number, duration: number, gain = 0.35) {
  try {
    const ctx = getCtx(), osc = ctx.createOscillator(), g = ctx.createGain()
    osc.connect(g); g.connect(ctx.destination)
    osc.frequency.value = freq
    g.gain.setValueAtTime(gain, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    osc.start(); osc.stop(ctx.currentTime + duration)
  } catch { /* audio no disponible */ }
}
export function playBipBip(freq: number, reps = 2, gain = 0.35) {
  try {
    const ctx = getCtx()
    for (let i = 0; i < reps; i++) {
      const osc = ctx.createOscillator(), g = ctx.createGain()
      osc.connect(g); g.connect(ctx.destination); osc.frequency.value = freq
      const t = ctx.currentTime + i * 0.30
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01)
      g.gain.setValueAtTime(gain, t + 0.12); g.gain.linearRampToValueAtTime(0, t + 0.15)
      osc.start(t); osc.stop(t + 0.16)
    }
  } catch { /* audio no disponible */ }
}
export function playAscending(s: number, e: number, d: number) {
  try {
    const ctx = getCtx(), osc = ctx.createOscillator(), g = ctx.createGain()
    osc.connect(g); g.connect(ctx.destination)
    osc.frequency.setValueAtTime(s, ctx.currentTime)
    osc.frequency.linearRampToValueAtTime(e, ctx.currentTime + d)
    g.gain.setValueAtTime(0.35, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d)
    osc.start(); osc.stop(ctx.currentTime + d)
  } catch { /* audio no disponible */ }
}
// 2 pulsos largos y graves — misma idea "de calma" del patrón de
// vibración de Pausar, con más ganancia porque a igual volumen un tono
// grave se percibe más bajo que uno agudo (curvas isofónicas).
export function playLongDoublePulse(freq: number, pulseDur: number, gapDur: number, gain = 0.55) {
  try {
    const ctx = getCtx()
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator(), g = ctx.createGain()
      osc.connect(g); g.connect(ctx.destination); osc.frequency.value = freq
      const t = ctx.currentTime + i * (pulseDur + gapDur)
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.03)
      g.gain.setValueAtTime(gain, t + pulseDur - 0.05); g.gain.linearRampToValueAtTime(0, t + pulseDur)
      osc.start(t); osc.stop(t + pulseDur + 0.02)
    }
  } catch { /* audio no disponible */ }
}

// Sonido PPA (elección de Nestor, 2026-12-14, laboratorio de sonido «tu elección, tal cual»):
// kalimba cálida para Pausar y Pensar, marimba para el vaivén de Actuar, todo en registro grave para
// que no sea agudo ni hostigante. El compás es el de ritmoPpa.ts (el mismo de la luz y la vibración):
//   · Pausar: dos notas que bajan (Sol3 → Re3), 2 ciclos completos.
//   · Pensar: tres notas que suben (Sol3 → La3 → Si3), 3 ciclos completos.
//   · Actuar: Re3 – La3 alternadas sin pausa, hasta que el jugador actúa (tope 5 s).
// Devuelve una función para detenerlo (Control la usa cuando el jugador levanta un cubo en Actuar).
const NOTA = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
type Instrumento = { parciales: [number, number, number][]; brillo: number }
// [múltiplo, amplitud, fracción de la caída]
const KALIMBA_CALIDA: Instrumento = { parciales: [[1, 1, 1], [2, 0.3, 0.5], [3, 0.08, 0.3], [5.4, 0.05, 0.1]], brillo: 1800 }
const MARIMBA: Instrumento = { parciales: [[1, 1, 1], [4, 0.22, 0.2], [10, 0.03, 0.06]], brillo: 1600 }

// Eco corto y cálido (sala pequeña), creado una sola vez sobre el contexto compartido.
let ecoBus: GainNode | null = null
function eco(ctx: AudioContext): GainNode {
  if (ecoBus && ecoBus.context === ctx) return ecoBus
  ecoBus = ctx.createGain(); ecoBus.gain.value = 0.2
  const d = ctx.createDelay(); d.delayTime.value = 0.14
  const fb = ctx.createGain(); fb.gain.value = 0.3
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000
  ecoBus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(ctx.destination)
  return ecoBus
}

function golpe(ctx: AudioContext, bus: GainNode, osc: OscillatorNode[], t: number, nota: number, inst: Instrumento, gain: number, dec: number) {
  const f = NOTA(nota), out = ctx.createGain(), lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'; lp.frequency.value = inst.brillo; lp.Q.value = 0.5
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(gain, t + 0.004)
  out.gain.exponentialRampToValueAtTime(0.0008, t + dec)
  out.connect(lp); lp.connect(bus)
  for (const [mult, amp, frac] of inst.parciales) {
    const o = ctx.createOscillator(), a = ctx.createGain()
    o.type = 'sine'; o.frequency.value = f * mult
    a.gain.setValueAtTime(amp, t); a.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.05, dec * frac))
    o.connect(a); a.connect(out); o.start(t); o.stop(t + dec + 0.05)
    osc.push(o)
  }
}

/** Suena la señal de la fase. Pausar y Pensar duran sus ciclos completos (duracionSenalMs) sin
 *  importar `totalDurationSec`; Actuar dura `totalDurationSec` (el tope). Devuelve cómo detenerla. */
export function playPpaFeedback(fase: 'pausar' | 'pensar' | 'actuar', totalDurationSec: number): () => void {
  try {
    const ctx = getCtx(), t0 = ctx.currentTime + 0.02, osc: OscillatorNode[] = []
    const bus = ctx.createGain(); bus.connect(ctx.destination); bus.connect(eco(ctx))
    const dur = fase === 'actuar' ? totalDurationSec : duracionSenalMs(fase) / 1000
    if (fase === 'actuar') {
      const notas = RITMO_NOTAS.actuar, paso = RITMO_ACTUAR_PASO_MS / 1000
      for (let k = 0, t = 0; t < dur - 1e-6; k++, t += paso) golpe(ctx, bus, osc, t0 + t, notas[k % notas.length], MARIMBA, 0.34, 0.5)
    } else {
      const tramos = RITMO_TRAMOS[fase], cicloS = tramos.reduce((a, b) => a + b, 0) / 1000
      // Cada nota arranca con un tramo «encendido» (índices pares), igual que el pulso de la vibración.
      const inicios: number[] = []
      for (let i = 0, acc = 0; i < tramos.length; acc += tramos[i], i++) if (i % 2 === 0) inicios.push(acc / 1000)
      const notas = RITMO_NOTAS[fase]
      for (let c = 0; c < dur - 1e-6; c += cicloS) {
        inicios.forEach((ini, k) => {
          if (fase === 'pausar') golpe(ctx, bus, osc, t0 + c + ini, notas[k], KALIMBA_CALIDA, 0.5, k === 0 ? 1.2 : 1.3)
          else golpe(ctx, bus, osc, t0 + c + ini, notas[k], KALIMBA_CALIDA, 0.41, 0.6)
        })
      }
    }
    let detenido = false
    return () => {
      if (detenido) return
      detenido = true
      const ahora = ctx.currentTime
      bus.gain.setValueAtTime(bus.gain.value, ahora); bus.gain.linearRampToValueAtTime(0, ahora + 0.06)
      for (const o of osc) { try { o.stop(ahora + 0.08) } catch { /* ya terminó */ } }
    }
  } catch { return () => {} /* audio no disponible */ }
}

// Beep de la cuenta regresiva sincronizada (3, 2, 1, ¡Inicia!): tono
// corto de tono ascendente por tick, más largo/agudo en el último para
// que se distinga claramente del resto.
export function playCountdownBeep(tick: 3 | 2 | 1 | 0) {
  const freqs: Record<3 | 2 | 1 | 0, number> = { 3: 440, 2: 550, 1: 660, 0: 880 }
  const duration = tick === 0 ? 0.35 : 0.18
  playTone(freqs[tick], duration, tick === 0 ? 0.5 : 0.35)
}

// Zumbido corto y grave para movimientos ilegales — distinto de los 3
// tonos de PPA para no confundirse con una fase real.
export function playError() {
  try {
    const ctx = getCtx()
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator(), g = ctx.createGain()
      osc.type = 'square'
      osc.connect(g); g.connect(ctx.destination)
      osc.frequency.value = 140
      const t = ctx.currentTime + i * 0.14
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.01)
      g.gain.setValueAtTime(0.25, t + 0.08); g.gain.linearRampToValueAtTime(0, t + 0.11)
      osc.start(t); osc.stop(t + 0.12)
    }
  } catch { /* audio no disponible */ }
}
