import { useEffect, useRef, type KeyboardEvent } from 'react'
import {
  Activity, BatteryCharging, Box, Boxes, Cable, ChevronDown, CircleCheck, Cpu,
  ListChecks, Monitor, Power, Router, Server, TriangleAlert, Wrench, X,
  type LucideIcon,
} from 'lucide-react'
import { CONSULTAS_ENCENDIDO, PASOS_ENCENDIDO, type SeccionEncendido } from '../../core/guia'
import './GuiaEncendido.css'

const pasos = [
  [PASOS_ENCENDIDO.preparacion, BatteryCharging],
  [PASOS_ENCENDIDO.router, Router],
  [PASOS_ENCENDIDO.computador, Monitor],
  [PASOS_ENCENDIDO.servidor, Server],
  [PASOS_ENCENDIDO.base, Power],
  [PASOS_ENCENDIDO.cubos, Box],
  [PASOS_ENCENDIDO.verificacion, ListChecks],
] as const

function Detalle({ seccion, icono: Icono, numero, ordenado }: {
  seccion: SeccionEncendido
  icono: LucideIcon
  numero?: number
  ordenado?: boolean
}) {
  const Lista = ordenado ? 'ol' : 'ul'
  return (
    <details className="guia-encendido__detalle">
      <summary>
        <Icono size={22} className="guia-encendido__icono" aria-hidden="true" />
        <span>{numero && <span className="guia-encendido__numero">{numero}. </span>}{seccion.titulo}</span>
        <ChevronDown size={18} className="guia-encendido__flecha" aria-hidden="true" />
      </summary>
      <div className="guia-encendido__instrucciones">
        <Lista>{seccion.puntos.map(texto => <li key={texto}>{texto}</li>)}</Lista>
        {seccion.senal && <p><CircleCheck size={16} aria-hidden="true" /><span><strong>Qué observar. </strong>{seccion.senal}</span></p>}
        {seccion.revision && <p><Wrench size={16} aria-hidden="true" /><span><strong>Qué revisar. </strong>{seccion.revision}</span></p>}
      </div>
    </details>
  )
}

function Esquema() {
  return (
    <figure className="guia-encendido__esquema">
      <h3>Conexiones WiFi</h3>
      <div className="guia-encendido__nodos" aria-hidden="true">
        <span><Monitor />PC</span>
        <span><Router />Router</span>
        <span><Cpu />Base</span>
        <span><Boxes />Cubos</span>
      </div>
      <figcaption>El PC y la base se conectan al router NombreRedLocal. Los cubos usan la red propia de la base.</figcaption>
    </figure>
  )
}

function navegarConFlechas(e: KeyboardEvent<HTMLDialogElement>) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const resumenes = Array.from(e.currentTarget.querySelectorAll('summary'))
  const actual = resumenes.findIndex(resumen => resumen === e.target)
  const siguiente = actual + (e.key === 'ArrowRight' ? 1 : -1)
  if (resumenes[siguiente]) {
    e.preventDefault()
    resumenes[siguiente].focus()
  }
}

export default function GuiaEncendido({ onCerrar }: { onCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialogo.current?.showModal() }, [])

  return (
    <dialog ref={dialogo} aria-labelledby="guia-encendido-titulo" className="guia-encendido"
      onClose={onCerrar} onKeyDown={navegarConFlechas}
      onClick={e => { if (e.target === e.currentTarget) dialogo.current?.close() }}>
      <div className="guia-encendido__interior">
        <header className="guia-encendido__cabecera">
          <h2 id="guia-encendido-titulo"><Cable aria-hidden="true" />Guía de encendido y conexiones</h2>
          <button type="button" aria-label="Cerrar guía" title="Cerrar guía" onClick={() => dialogo.current?.close()}><X aria-hidden="true" /></button>
        </header>
        <div className="guia-encendido__cuerpo">
          <Esquema />
          <section className="guia-encendido__pasos" aria-label="Orden de encendido">
            <h3>Orden de encendido</h3>
            <ol>{pasos.map(([seccion, Icono], i) => (
              <li key={seccion.titulo}><Detalle seccion={seccion} numero={i + 1} icono={Icono} /></li>
            ))}</ol>
          </section>
          <section className="guia-encendido__consultas" aria-label="Durante y después del juego">
            <h3>Durante y después del juego</h3>
            <Detalle seccion={CONSULTAS_ENCENDIDO.sesion} icono={Activity} />
            <Detalle seccion={CONSULTAS_ENCENDIDO.apagado} icono={Power} ordenado />
            <Detalle seccion={CONSULTAS_ENCENDIDO.problemas} icono={TriangleAlert} />
            <p className="guia-encendido__manual">Manual completo · <span>MANUAL_ENCENDIDO_Y_CONEXIONES.md</span></p>
          </section>
        </div>
      </div>
    </dialog>
  )
}
