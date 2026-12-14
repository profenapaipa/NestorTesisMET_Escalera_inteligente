// Comprueba que el ritmo PPA de la pantalla (src/core/ppa/ritmoPpa.ts) es el MISMO que ejecuta el
// cubo físico (constantes RITMO_* y tablas VP_* de Cubo_Esclavo_v3.ino), que Actuar viaja como VP=3
// y que la luz es segura: nunca baja del piso y ninguna fase alterna fuerte/débil más de 3 veces por
// segundo (WCAG 2.3.1). Busca el firmware en el repositorio privado o en el público, como verificarEfectos.
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import * as R from '../src/core/ppa/ritmoPpa'
import { PPA_VIB_PATTERN } from '../src/core/ppa/ppaColors'

let fallos = 0
const chk = (c: boolean, m: string) => { console.log((c ? '  OK   ' : '  FALLO') + ' · ' + m); if (!c) fallos++ }

const candidatos = [
  resolve(process.cwd(), '../../Cubo_Esclavo_v3/Cubo_Esclavo_v3.ino'),
  resolve(process.cwd(), '../firmware/Cubo_Esclavo_v3/Cubo_Esclavo_v3.ino'),
]
const ruta = candidatos.find(existsSync)
if (!ruta) { console.log('  FALLO · no se encontró Cubo_Esclavo_v3.ino (buscado en ' + candidatos.join(' y ') + ')'); process.exit(1) }
const ino = readFileSync(ruta, 'utf8')

const constante = (nombre: string): number | null => {
  const m = ino.match(new RegExp(`const\\s+(?:float|unsigned long|int)\\s+${nombre}\\s*=\\s*([0-9.]+)f?\\s*;`))
  return m ? parseFloat(m[1]) : null
}
const tabla = (nombre: string): number[] | null => {
  const m = ino.match(new RegExp(`${nombre}\\[\\]\\s*=\\s*\\{([^}]*)\\}`))
  return m ? m[1].split(',').map(x => parseInt(x.trim(), 10)) : null
}
const igual = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-6

console.log('Constantes de ritmo (pantalla = firmware)')
const pares: [string, number][] = [
  ['RITMO_PISO', R.RITMO_PISO], ['RITMO_RAMPA_MS', R.RITMO_RAMPA_MS],
  ['RITMO_PAUSAR_PICO_1', R.RITMO_PAUSAR_PICOS[0]], ['RITMO_PAUSAR_PICO_2', R.RITMO_PAUSAR_PICOS[1]],
  ['RITMO_PAUSAR_CAIDA', R.RITMO_PAUSAR_CAIDA],
  ['RITMO_PENSAR_ESCALON_1', R.RITMO_PENSAR_ESCALONES[0]], ['RITMO_PENSAR_ESCALON_2', R.RITMO_PENSAR_ESCALONES[1]],
  ['RITMO_PENSAR_ESCALON_3', R.RITMO_PENSAR_ESCALONES[2]],
  ['RITMO_ACTUAR_CICLO_MS', R.RITMO_ACTUAR_CICLO_MS], ['RITMO_ACTUAR_MIN', R.RITMO_ACTUAR_MIN],
  ['RITMO_ACTUAR_VIB_MIN', R.RITMO_ACTUAR_VIB_MIN],
]
for (const [n, v] of pares) { const f = constante(n); chk(igual(f, v), `${n}: firmware ${f} · pantalla ${v}`) }

console.log('Tramos de Pausar y Pensar')
chk(JSON.stringify(tabla('VP_PAUSAR')) === JSON.stringify(R.RITMO_TRAMOS.pausar), `VP_PAUSAR = ${R.RITMO_TRAMOS.pausar.join(', ')}`)
chk(JSON.stringify(tabla('VP_PENSAR')) === JSON.stringify(R.RITMO_TRAMOS.pensar), `VP_PENSAR = ${R.RITMO_TRAMOS.pensar.join(', ')}`)
chk(R.RITMO_NOTAS.actuar.length * R.RITMO_ACTUAR_PASO_MS === R.RITMO_ACTUAR_CICLO_MS, 'la ola de Actuar dura exactamente una vuelta de su melodía')
chk(/0\.5f\s*\+\s*0\.5f\s*\*\s*cosf/.test(ino) && Math.abs(R.brilloPpa('actuar', 0) - 1) < 1e-9, 'la ola de Actuar es la misma en pantalla y firmware (máxima en el «un»)')

console.log('Duración de cada señal (ciclos completos)')
const ciclo = (t: number[]) => t.reduce((x, y) => x + y, 0)
chk(R.duracionSenalMs('pausar') === 2 * ciclo(R.RITMO_TRAMOS.pausar), `Pausar: ${R.duracionSenalMs('pausar')} ms = 2 ciclos de ${ciclo(R.RITMO_TRAMOS.pausar)} ms`)
chk(R.duracionSenalMs('pensar') === 3 * ciclo(R.RITMO_TRAMOS.pensar), `Pensar: ${R.duracionSenalMs('pensar')} ms = 3 ciclos de ${ciclo(R.RITMO_TRAMOS.pensar)} ms`)
chk(R.duracionSenalMs('actuar') === R.RITMO_ACTUAR_TOPE_MS, `Actuar: hasta que el jugador actúa, tope ${R.RITMO_ACTUAR_TOPE_MS} ms`)

console.log('Números VP de cada fase')
chk(PPA_VIB_PATTERN.pausar.id === 1 && PPA_VIB_PATTERN.pensar.id === 2 && PPA_VIB_PATTERN.actuar.id === 3, 'pantalla: Pausar 1, Pensar 2, Actuar 3')
chk(/patron\s*>=\s*1\s*&&\s*patron\s*<=\s*3/.test(ino), 'firmware: acepta VP=1..3')
const maestro = [resolve(process.cwd(), '../../Maestro_v4/Maestro_v4.ino'), resolve(process.cwd(), '../firmware/Maestro_v4/Maestro_v4.ino')].find(existsSync)
if (maestro) chk(/\(int\)obj\["vibrationPattern"\]\s*>\s*0/.test(readFileSync(maestro, 'utf8')), 'maestro: reenvía cualquier VP>0 (incluido 3)')
else console.log('  ·    · Maestro_v4.ino no está en esta copia: no se comprueba el reenvío')

console.log('Seguridad visual (10 s de cada fase, muestreo cada 5 ms)')
for (const fase of ['pausar', 'pensar', 'actuar'] as const) {
  let min = 1, max = 0, cambios = 0, dir = 0, ancla = R.brilloPpa(fase, 0)
  for (let ms = 0; ms <= 10000; ms += 5) {
    const k = R.brilloPpa(fase, ms)
    min = Math.min(min, k); max = Math.max(max, k)
    // Cuenta un «destello» cada vez que el brillo cambia de sentido tras moverse ≥ 10 %.
    const d = k - ancla
    if (Math.abs(d) >= 0.1) { const s = Math.sign(d); if (dir !== 0 && s !== dir) cambios++; dir = s; ancla = k }
  }
  const porSegundo = cambios / 2 / 10
  chk(min >= R.RITMO_PISO - 1e-9 && max <= 1 + 1e-9, `${fase}: brillo entre ${min.toFixed(2)} y ${max.toFixed(2)} (piso ${R.RITMO_PISO})`)
  chk(porSegundo <= 3, `${fase}: ${porSegundo.toFixed(2)} destellos por segundo (máx. 3)`)
  const v = [0, 100, 700, 1500].map(ms => R.vibracionPpa(fase, ms))
  chk(v.every(x => x >= 0 && x <= 1), `${fase}: vibración dentro de 0-1`)
}

console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo coincide')
process.exit(fallos ? 1 : 0)
