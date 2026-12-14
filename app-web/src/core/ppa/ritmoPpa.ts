// Ritmo PPA (2026-12-13/14, decisiones de Nestor tras el laboratorio de sonido): el sonido, la luz y
// la vibración de cada fase siguen UN MISMO compás, en la pantalla y en el cubo físico. Este archivo es la única fuente del
// ritmo en el frontend; Cubo_Esclavo_v3.ino lleva las mismas constantes (RITMO_*) y
// `npm run ritmo:verificar` comprueba que coinciden.
//
// Criterio de diseño: que el estudiante reconozca la señal sin presión ni miedo.
//   · Pausar (calma): dos notas graves que bajan; la luz da dos pulsos, el segundo más tenue, y
//     descansa. Ciclo de 2 s; la señal dura 2 ciclos completos (4 s).
//   · Pensar (pregunta): tres notas que suben, en el mismo registro grave; la luz SUBE en tres
//     escalones (no parpadea) y se apaga despacio. Ciclo de 1,4 s; la señal dura 3 ciclos (4,2 s).
//   · Actuar (paso firme): vaivén continuo de dos notas en marimba (Re–La); la luz y la vibración
//     ondulan con cada «un-dos» (0,6 s). Dura hasta que el jugador levanta un cubo, con tope de 5 s.
// Pausar y Pensar terminan siempre su duración; solo Actuar se corta al actuar el jugador.
// Seguridad visual: ninguna fase alterna luz fuerte y débil más de ~1 vez por segundo (muy por
// debajo del límite de 3 destellos por segundo de WCAG 2.3.1), y la luz nunca baja del 30 %:
// el color de la fase se ve siempre.

import type { PPAPhase } from './ppaColors'

export const RITMO_PISO = 0.30            // brillo mínimo mientras dura la señal
export const RITMO_RAMPA_MS = 40          // subida y bajada de cada cambio (sin bordes duros)
export const RITMO_PAUSAR_PICOS = [1.00, 0.80] as const   // brillo de cada una de las dos notas
export const RITMO_PAUSAR_CAIDA = 0.30    // cuánto se apaga cada pulso mientras suena su nota
export const RITMO_PENSAR_ESCALONES = [0.55, 0.78, 1.00] as const // brillo tras cada nota
export const RITMO_ACTUAR_CICLO_MS = 600  // un «un-dos» del vaivén (dos notas de 300 ms)
export const RITMO_ACTUAR_MIN = 0.65      // brillo en el punto más bajo de la ola
export const RITMO_ACTUAR_VIB_MIN = 0.60  // fracción de la vibración en el punto más bajo
export const RITMO_ACTUAR_PASO_MS = 300   // una nota cada 300 ms
export const RITMO_ACTUAR_TOPE_MS = 5000  // Actuar se apaga solo si el jugador no actúa antes
export const RITMO_CICLOS = { pausar: 2, pensar: 3 } as const // ciclos completos de cada señal

// Tramos encendido/apagado en ms, empezando encendido (iguales a VP_PAUSAR / VP_PENSAR del firmware).
export const RITMO_TRAMOS: Record<'pausar' | 'pensar', number[]> = {
  pausar: [500, 200, 500, 800],
  pensar: [150, 150, 150, 150, 150, 650],
}

// Notas (número MIDI) de cada fase: escala pentatónica, nada disonante ni chillón.
export const RITMO_NOTAS = {
  pausar: [55, 50],       // Sol3 → Re3, bajan
  pensar: [55, 57, 59],   // Sol3 → La3 → Si3, suben (mismo registro que Pausar)
  actuar: [50, 57],       // Re3 – La3, se alternan: un ciclo = 2 × 300 ms
} as const

/** Duración total de la señal de cada fase: ciclos completos, nunca cortada a mitad de ronda. */
export function duracionSenalMs(fase: PPAPhase): number {
  if (fase === 'actuar') return RITMO_ACTUAR_TOPE_MS
  return RITMO_CICLOS[fase] * RITMO_TRAMOS[fase].reduce((a, b) => a + b, 0)
}

const ciclo = (t: number[]) => t.reduce((a, b) => a + b, 0)
const rampa = (s: number, largo: number) => Math.min(1, s / RITMO_RAMPA_MS, (largo - s) / RITMO_RAMPA_MS)
// Ola de Actuar: máxima en el «un» (inicio de cada par) y mínima en el «dos».
const ola = (ms: number) => 0.5 + 0.5 * Math.cos((2 * Math.PI * (ms % RITMO_ACTUAR_CICLO_MS)) / RITMO_ACTUAR_CICLO_MS)

/** Tramo en curso a los `ms` de iniciada la señal: índice y ms dentro del tramo. */
function tramo(t: number[], ms: number) {
  let s = ms % ciclo(t), i = 0
  while (s >= t[i]) { s -= t[i]; i++ }
  return { i, s }
}

/** Brillo de la luz (0–1, multiplica el color de la fase) a los `ms` de iniciada la señal. */
export function brilloPpa(fase: PPAPhase, ms: number): number {
  if (fase === 'actuar') return RITMO_ACTUAR_MIN + (1 - RITMO_ACTUAR_MIN) * ola(ms)
  const t = RITMO_TRAMOS[fase]
  const { i, s } = tramo(t, ms)
  if (fase === 'pausar') {
    if (i % 2 === 1) return RITMO_PISO
    const pico = RITMO_PAUSAR_PICOS[i / 2]
    const nivel = pico * (1 - RITMO_PAUSAR_CAIDA * (s / t[i]))
    return RITMO_PISO + (nivel - RITMO_PISO) * rampa(s, t[i])
  }
  // Pensar: escalones que suben y se sostienen en los huecos; al final se apaga despacio.
  if (i < 5) {
    const escalon = Math.floor(i / 2)                       // nota 0, 1 o 2
    const antes = escalon === 0 ? RITMO_PISO : RITMO_PENSAR_ESCALONES[escalon - 1]
    const ahora = RITMO_PENSAR_ESCALONES[escalon]
    if (i % 2 === 1) return ahora                            // hueco: se sostiene
    return antes + (ahora - antes) * Math.min(1, s / RITMO_RAMPA_MS)
  }
  return RITMO_PENSAR_ESCALONES[2] + (RITMO_PISO - RITMO_PENSAR_ESCALONES[2]) * (s / t[5])
}

/** Vibración (0–1, multiplica la intensidad de la fase) a los `ms` de iniciada la señal. */
export function vibracionPpa(fase: PPAPhase, ms: number): number {
  if (fase === 'actuar') return RITMO_ACTUAR_VIB_MIN + (1 - RITMO_ACTUAR_VIB_MIN) * ola(ms)
  return tramo(RITMO_TRAMOS[fase], ms).i % 2 === 0 ? 1 : 0
}
