// Textos de la guía de uso y de las limitaciones conocidas: una sola fuente
// para la aplicación (pantalla de inicio, cada pestaña, ventana de
// limitaciones) y para la documentación del repositorio.
//
// Fase 1 (advertencias) y fase 2 (guía rápida) del plan del 2026-11-20.

export type Limitacion = { titulo: string; texto: string; donde: string }

// Lo que hay que saber antes de usar los datos. Cada una aparece también, en
// corto, en el lugar donde se toma la decisión (`donde`).
export const LIMITACIONES: Limitacion[] = [
  {
    titulo: 'Los datos viven solo en este equipo',
    texto: 'Sesiones e informes se guardan en el almacenamiento de este navegador, en este equipo. No se suben a internet ni se ven desde otro computador, y se pierden si se borran los datos del navegador. En Control, además, el servidor local escribe cada evento en un archivo de este computador (carpeta bitacoras/ del servidor), con el nombre del participante. Para conservar los datos: «Descargar copia» en Informes, una carpeta de sesión, o descargar cada informe.',
    donde: 'Pantalla de inicio e Informes',
  },
  {
    titulo: 'El análisis de la mediación es descriptivo, no causal',
    texto: 'Compara las decisiones que siguieron a una señal con las que siguieron a un anillo lleno que no se envió. Como la persona que opera decide qué enviar, la diferencia no prueba que la señal la cause; describe lo que ocurrió.',
    donde: 'Bloque de mediación de los informes',
  },
  {
    titulo: 'Los perfiles de ejemplo son simulados',
    texto: 'Los perfiles «Simulado» los genera el programa con las mismas reglas del juego para ilustrar combinaciones de ramificación y buclicidad. No son personas ni resultados de ningún estudio.',
    donde: 'Pantalla de inicio e Informes',
  },
]

// Fase 2 · Guía rápida: los tres caminos de la pantalla de inicio.
export const CAMINOS = [
  {
    titulo: 'Probar sin hardware',
    pasos: 'Entra con un perfil (o ADMIN) y abre Tutorial guiado o Simulación libre. Todo queda registrado y luego se ve en Informes.',
  },
  {
    titulo: 'Sesión con los cubos',
    pasos: 'Sigue la Guía de encendido en Control: router, computador y servidor, base y cubos. Escribe el participante y quien opera, revisa la verificación previa e inicia el intento.',
  },
  {
    titulo: 'Analizar datos',
    pasos: 'En Informes elige un perfil: informe de la sesión, informe entre sesiones y paquete de datos (CSV con diccionario). Los perfiles simulados sirven para practicar la lectura de R y β.',
  },
]

// Fase 2 · «Cómo usar esta vista», por pestaña.
export const GUIA_VISTA: Record<string, { pasos: string[]; ojo?: string }> = {
  control: {
    pasos: [
      'Escribe quién opera y elige los pares; revisa la verificación previa (base, cubos, lectura del tablero).',
      'Inicia el intento: la ronda de identificación por IP confirma qué cubo hay en cada casilla.',
      'Los anillos de mediación se llenan solos; tú decides cuándo enviar cada fase tocando su anillo, o la dejas pasar.',
      'Abre la Vista del jugador en otra pantalla para quien juega, y usa los marcadores para el EEG si se está registrando.',
    ],
    ojo: 'Necesita la base, los cubos y el servidor encendidos; sin ellos aparece «Desconectado».',
  },
  jugador: {
    pasos: ['Es la pantalla que mira quien juega: solo los cubos, el cronómetro (si el operador lo deja visible) y qué hacer tras una jugada inválida.'],
  },
  tutorial: {
    pasos: [
      'Cinco niveles, de uno a cinco pares: conviene hacerlos en orden.',
      'Las reglas se explican con animaciones; hay pistas a demanda y se puede deshacer.',
      'Cada nivel superado queda registrado para el informe.',
    ],
  },
  libre: {
    pasos: [
      'Elige los pares e inicia el intento: el juego completo, sin ayudas.',
      'El grafo de la derecha dibuja el recorrido en vivo sobre todas las posiciones posibles.',
      '«Control simulado» permite ensayar la mediación con los anillos, sin cubos.',
    ],
  },
  observador: {
    pasos: [
      'Espejo de Control, de solo lectura, para una segunda persona.',
      'Permite tomar notas y marcas cualitativas por intento.',
    ],
  },
  informes: {
    pasos: [
      'Elige un perfil para ver sus sesiones; «Ver informe» abre el informe de una sesión.',
      '«Generar informe macro» compara las sesiones de un perfil entre sí.',
      'Descarga en PDF, HTML, CSV o JSON, o guarda el informe en el historial del navegador.',
      'El paquete de datos trae las tablas en CSV con su diccionario, seudonimizado por defecto.',
    ],
    ojo: 'Todo se guarda en este navegador: descarga una copia para conservarlo.',
  },
}

export type SeccionEncendido = {
  titulo: string
  puntos: string[]
  senal?: string
  revision?: string
}

// El router fija el canal de la base; el servidor debe estar disponible antes
// del descubrimiento. Este orden también se aplica al resumen de Inicio.
export const PASOS_ENCENDIDO = {
  preparacion: {
    titulo: 'Prepara los cubos',
    puntos: [
      'Deja los cubos sobre la base durante al menos 30 min para cargarlos.',
      'El maestro y los 10 cubos deben tener firmware de la misma fecha. En cada cubo, NUMERO_CUBO (1–10) debe coincidir con su etiqueta.',
    ],
  },
  router: {
    titulo: 'Enciende el router',
    puntos: [
      'Enchúfalo y espera de 1 a 2 min. Déjalo en un canal fijo.',
      'El maestro crea su propia red en el canal del router. Si arranca antes del router, los cubos siguen buscando el canal.',
    ],
    senal: 'Espera a que las luces de WiFi estén estables antes de continuar.',
  },
  computador: {
    titulo: 'Conecta el computador',
    puntos: ['Conecta el PC a NombreRedLocal. Selecciona red privada en Windows. Esta red local funciona aunque indique «sin internet».'],
  },
  servidor: {
    titulo: 'Inicia el servidor',
    puntos: [
      'En Backend-Cubos-Inteligentes-main, ejecuta npm run dev.',
      'Abre una sola ventana de Control para evitar duplicar la bitácora. La Vista del jugador sí puede ir en otra ventana. Control mostrará «Desconectado» hasta que enciendas la base.',
    ],
    senal: 'El backend indica «Servidor corriendo en el puerto 3000» y «Escuchando descubrimiento en puerto 4210».',
    revision: 'Si el puerto está ocupado, cierra el backend anterior. Revisa que el firewall permita el puerto 3000 y UDP 4210.',
  },
  base: {
    titulo: 'Enciende la base',
    puntos: [
      'Conecta el banco de energía por USB y mueve los tres interruptores del maestro (I, D, M) hacia la derecha.',
      'Espera unos 15 s a que el maestro ponga en marcha su red antes de encender los cubos.',
    ],
    senal: 'Se enciende el LED rojo del maestro. El backend indica «ESP32 … descubrió este backend» y «Base física conectada».',
    revision: 'Si el backend no anuncia el descubrimiento, comprueba la red del PC y el puerto 4210 del firewall. Después, reinicia el maestro.',
  },
  cubos: {
    titulo: 'Enciende los cubos uno a uno',
    puntos: [
      'Acciona el interruptor lateral con una punta por el orificio de la pared izquierda.',
      'Comprueba el parpadeo y el color de cada cubo antes de encender el siguiente.',
    ],
    senal: 'La cantidad de parpadeos blancos coincide con el número de la etiqueta. Luego el cubo queda azul (1–5) o rojo (6–10).',
    revision: 'El magenta fijo indica que busca la red del maestro. Espera mientras reintenta. Si la luz es muy tenue, carga la batería.',
  },
  verificacion: {
    titulo: 'Verifica el enlace y las casillas',
    puntos: [
      'En Control, comprueba «Conectado», 10 de 10 cubos y una latencia menor de 30 ms en el panel de enlace.',
      'En «Probar base», levanta y apoya un cubo en cada casilla hasta ver las 11 con ✓.',
      'Pulsa «Reidentificar cubos (IP)» y compara el tablero en pantalla con el físico. Deben coincidir.',
    ],
    revision: 'Si una casilla no registra la salida, intercambia dos cubos. Si la falla se queda en la casilla, revisa la base.',
  },
} satisfies Record<string, SeccionEncendido>

export const CONSULTAS_ENCENDIDO = {
  sesion: {
    titulo: 'Durante la sesión',
    puntos: [
      'Mantén encendido el maestro durante el intento. Si se reinicia, los cubos vuelven solos en unos 10 s. Después, pulsa «Reidentificar cubos (IP)».',
      'Si cambia la IP del PC, reinicia el maestro. Si reinicias el backend con la misma IP, Control se reconecta solo.',
      'Un cubo en magenta perdió la red. Revisa su batería y la distancia al maestro.',
    ],
  },
  apagado: {
    titulo: 'Orden de apagado',
    puntos: [
      'Termina o reinicia el intento y descarga las bitácoras.',
      'Cierra Control y la Vista del jugador.',
      'Apaga los cubos y apóyalos en la base para cargarlos.',
      'Apaga el maestro con los interruptores I, D y M.',
      'Detén el backend con Ctrl + C. Apaga el router al final.',
    ],
    revision: 'Si apagas el maestro con los cubos encendidos, quedan en magenta buscando red y gastan batería.',
  },
  problemas: {
    titulo: 'Problemas frecuentes',
    puntos: [
      'Control «Desconectado» con el maestro encendido. Revisa el backend y la red. Después, reinicia el maestro.',
      'Cubos magenta con el maestro encendido. Comprueba si el maestro arrancó antes que el router o si las fechas del firmware son distintas.',
      'Pantalla desordenada con los cubos físicos en orden. Pulsa «Reidentificar cubos (IP)».',
      'Dos cubos con el mismo número se disputan la IP. El panel registra «cubo_distinto».',
      'Si un cubo se reinicia solo, revisa la batería y los contactos.',
    ],
  },
} satisfies Record<string, SeccionEncendido>
