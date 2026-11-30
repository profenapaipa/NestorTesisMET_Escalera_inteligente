import type { CSSProperties, ReactNode } from 'react'
import './FilaTablero.css'

// El grid reparte el espacio en el primer pintado, incluso antes de que llegue la telemetría.
export function FilaTablero({ casillas, anchoCubo, className, children }: {
  casillas: number; anchoCubo: number; className: string; children: ReactNode
}) {
  const dimensiones = { '--casillas': casillas, '--ancho-cubo': `${anchoCubo}px` } as CSSProperties
  return <div className={`tablero-fila ${className}`} style={dimensiones}>{children}</div>
}

// Once blancos táctiles de 44 px no caben en una fila de teléfono.
// El selector nativo ofrece la misma acción por casilla, también mediante teclado.
export function SelectorCasilla({ ids, primera, elegido, alElegir, permiteVacia = false, disabled = false }: {
  ids: number[]
  primera: number
  elegido?: number | null
  alElegir: (indice: number) => void
  permiteVacia?: boolean
  disabled?: boolean
}) {
  return (
    <select className="selector-casilla" aria-label={permiteVacia ? 'Elegir cubo o destino' : 'Seleccionar cubo'}
      value="" disabled={disabled} onChange={e => alElegir(Number(e.target.value))}>
      <option value="" disabled>{elegido ? `Cubo ${elegido} seleccionado` : permiteVacia ? 'Elegir cubo o destino' : 'Seleccionar cubo'}</option>
      {ids.map((id, i) => (id || permiteVacia) ? (
        <option key={i} value={i}>{id ? `Cubo ${id}` : 'Hueco'} · casilla {primera + i + 1}</option>
      ) : null)}
    </select>
  )
}
