# La Escalera inteligente

Herramienta híbrida físico-virtual del juego **La Escalera** (salto de la rana): un tablero de cubos inteligentes (ESP32) y una aplicación web. Las dos comparten el mismo motor de reglas, el grafo del espacio del problema en vivo, las métricas de trayectoria y un protocolo de mediación Pausar–Pensar–Actuar bajo control Mago de Oz.

**Versión actual: 0.14.9** (en desarrollo activo). Cómo ha evolucionado: tabla en [Historial de versiones](#historial-de-versiones); detalle en [`app-web/CHANGELOG.md`](app-web/CHANGELOG.md).

**Pruébala en el navegador, sin instalar nada:** https://profenapaipa.github.io/NestorTesisMET_Escalera_inteligente/

Sin hardware funcionan el Tutorial guiado, la Simulación libre, el Control simulado y los Informes. Control Mago de Oz aparece como «Desconectado», porque necesita la base y los cubos. Los perfiles de ejemplo son **simulados**: los genera el programa con las mismas reglas del juego, para ilustrar combinaciones de ramificación y buclicidad, y no contienen datos de ninguna persona.

## Contenido

| Carpeta | Qué hay |
|---|---|
| `app-web/` | Aplicación React + TypeScript + Vite (vistas, motor de reglas, grafo, métricas, informes). |
| `backend/` | Servidor Node.js (Express + Socket.IO) entre la aplicación y el maestro ESP32. |
| `firmware/` | Firmware v3 del maestro (`Maestro_v3`, ESP32) y de los cubos (`Cubo_Esclavo_v3`, ESP32-C3). |
| `herramientas/` | Scripts de análisis: prueba de banco y sincronización con EEG. |
| `docs/` | Manual de encendido y conexiones, guía de ensayo y estado visual de los cubos. |

## Uso local

Requisitos: Node.js 20 o superior.

```bash
cd app-web
npm ci
npm run dev          # http://localhost:5173
```

Con el hardware, el servidor se arranca aparte (`cd backend && npm ci && npm run dev`). En Windows, `iniciar-cubos.bat` abre las dos ventanas.

### Comprobaciones automáticas

```bash
cd app-web
npm run reglas:auditar && npm run grafo:verificar && npm run metricas:verificar \
  && npm run caminos:verificar && npm run animaciones:verificar \
  && npm run importacion:verificar && npm run ppa:verificar && npm run datos:verificar
```

## Firmware

Las credenciales WiFi **no** están en el código. En cada carpeta de `firmware/`, copia `secrets.example.h` como `secrets.h` y completa los valores. `secrets.h` está excluido de git. Se compila con Arduino IDE o `arduino-cli`. El maestro usa ESP32 DevKit V1 y los cubos ESP32-C3 SuperMini; en cada cubo solo se configura `NUMERO_CUBO` (1 a 10).

## Historial de versiones

El software se ha desarrollado y mejorado por etapas. Cada informe, sesión y paquete de datos dice con qué versión se hizo.

<!-- tabla-versiones:inicio -->
| Versión | Hito | Qué cambió |
|---|---|---|
| **0.14.9** | Intentos anteriores tenues en el grafo | Mientras se juega, los recorridos de los intentos anteriores de la sesión quedan en el grafo como una huella tenue y el intento en curso se ve nítido y centrado; en los informes todos los recorridos se ven sin atenuar. |
| **0.14.8** | Riel vertical para las vistas de Control | Control Mago de Oz, Vista del jugador y Vista de observador pasan a un riel vertical a la izquierda, con ícono y texto: expandido en pantallas anchas, contraído a íconos en las angostas y como fila en el celular. |
| **0.14.7** | Subsección visible en Control Mago de Oz | La pestaña dice completo «1 · Control Mago de Oz» y, al entrar, Control, Vista del jugador y Vista de observador quedan en una subsección siempre visible bajo las pestañas, en lugar de un menú desplegable. |
| **0.14.6** | Control Mago de Oz agrupa sus tres vistas | La pestaña «1 · Control Mago de Oz» despliega Control, Vista del jugador y Vista de observador; las demás pestañas quedan como 2 · Tutorial, 3 · Simulación y 4 · Informes. |
| **0.14.5** | Avisos breves arriba y versiones sin fechas | El aviso de una jugada no permitida es una línea sobre los cubos (también en la Vista de observador), la mediación queda centrada con botones tenues, el historial de versiones ya no lleva fechas y la aplicación avisa cuando se actualiza. |
| **0.14.4** | Cuenta regresiva semáforo y mediación en el tablero | La cuenta regresiva es un semáforo en los cubos y en la pantalla (3 y 2 rojo, 1 ámbar, ¡Inicia! verde) y los controles de mediación quedan dentro del tablero, a la vista aunque aparezca el aviso de una jugada inválida. |
| **0.14.3** | Animación ágil y mediación en un solo panel | Los cubos se mueven más rápido y fluidos (cada cubo se anima por su cuenta, sin redibujar el tablero entero) y la mediación y el control de cubos quedan en un solo panel bajo el tablero, sin botones repetidos. |
| **0.14.2** | Lo físico y lo virtual sincronizados | La pantalla reproduce paso a paso los efectos del firmware (bloqueo, victoria, cuenta regresiva) y el sonido de encaje suena en el mismo instante en que el cubo golpea la base. |
| **0.14.1** | Juego fluido en cualquier equipo y sonido de encaje | El grafo sigue al jugador centrado y con zoom sin volver a dibujarse en cada jugada; el tablero 3D dibuja cada cubo por separado y comparte sus efectos; sonido suave de encaje (madera e imán) que se puede apagar con un botón. |
| **0.14.0** | Tablero 3D realista y órdenes con confirmación | Vista 3D del tablero (MDF por defecto, también Minimalista) con cámara central y luz realista, en Control y en las simulaciones; señales PPA, error y desconexión animados como el cubo real; las órdenes al maestro ya no se pierden: se confirman y se reenvían. |
| **0.13.0** | Enlace confiable con el maestro y pausa técnica | El servidor y la pantalla reconocen envíos repetidos o perdidos del maestro y avisan si se reinició; pausa técnica separada de Pausar; la vista del jugador ya no muestra diagnóstico; historial de versiones con el detalle de cada una. |
| **0.12.3** | El juego al centro de la atención | Simulación libre y Tutorial guiado: el tablero ocupa el 60 % del ancho y el grafo el 40 % (antes el grafo se llevaba más de la mitad). Vista de observador: tablero, registro de observaciones y grafo, en ese orden, con el cronómetro centrado. |
| **0.12.2** | Logo oficial en la pestaña del navegador | La pestaña del navegador muestra la marca de Escalera Inteligente (escalera azul y roja) en lugar del ícono genérico de la herramienta de compilación, que además no cargaba en GitHub Pages; ícono para iPhone/iPad y color de la barra del navegador en el celular. |
| **0.12.1** | Textos sin montarse en celular y computador | Barra superior en dos carriles: las pestañas no se parten en dos líneas y las acciones (versión, Terminar sesión, perfil) siempre se ven; nombres cortos de pestaña cuando no caben; en el celular, «Cómo usar esta vista» empieza cerrada, las tarjetas de nivel del tutorial y las de Pausar/Pensar/Actuar ya no se exprimen y los títulos de sección bajan de línea en vez de partirse. |
| **0.12.0** | Accesibilidad | Página en español para lectores de pantalla; más contraste en textos secundarios y bordes; conexión de cada cubo con símbolo además del color; respeto de «reducir movimiento»; controles de 44 px en pantallas táctiles; pestañas como navegación con nombre; avisos del tutorial anunciados. |
| **0.11.0** | Primera versión pública con historial propio | Colores de los grafos auditados para daltonismo y contraste; leyenda y «cómo leerlo» en cada grafo; correcciones de una auditoría independiente (análisis de la mediación, motor PPA, importación, exportación). |
| **0.10.0** \* | Celulares, ayuda integrada y grafos para publicar | Interfaz adaptada a celulares; limitaciones conocidas y guía rápida en la app; paleta académica; figura HD de cada grafo con leyenda y créditos. |
| **0.9.0** \* | Versionado y trazabilidad | Versión y commit en cada informe, sesión y paquete; fechas al segundo con zona horaria; HTML interactivo con rutas mínimas; perfiles simulados descriptivos. |
| **0.8.0** \* | Repositorio público y protección de datos | Software publicado aparte; ejemplos sintéticos; credenciales fuera del código; un motor de mediación para las tres vistas; paquete de datos seudonimizado; marcadores EEG. |
| **0.7.0** \* | Métricas, mediación y cubos v3 | Agregación ponderada y eficiencia; tiempos de planificación; efecto de la mediación en los informes; firmware v3 tras la prueba de banco; respaldo durable. |
| **0.6.0** \* | Tablero físico en vivo | Estado real del tablero, vista del jugador, telemetría de los cubos y sincronización con el EEG. |
| **0.5.0** \* | Informes y perfiles | Informes en dos niveles, perfiles con historial, publicación en GitHub Pages; las métricas consideran que la solución mínima no es única. |
| **0.4.0** \* | Reglas oficiales y grafo de estados | Reglas del juego según el libro (Fig. 3.3) y grafo del espacio del problema en vivo. |
| **0.3.0** \* | Tutorial y simulación | Tutorial guiado con motor pedagógico, Simulación libre y Vista de observador. |
| **0.2.0** \* | Consola de operación | Menor latencia entre maestro y cubos, control de partida con código de colores e identidad visual. |
| **0.1.0** \* | Estructura propia sobre ACACIA | Pestañas de Control, Simulación y Observador, controlador simulado y bitácoras, sobre la línea base del proyecto ACACIA (módulo INNOVA). |

\* Versión interna, desarrollada en el repositorio privado de la tesis antes de que empezara el historial público (numerada a partir de los hitos de su historial de commits). El historial público empieza en la **0.11.0**.
<!-- tabla-versiones:fin -->

## Origen

El diseño mecánico y electrónico de los cubos y una primera versión del software de control provienen del módulo INNOVA del proyecto ACACIA (ver `NOTICE.md`). Este repositorio contiene la versión reescrita y ampliada que se desarrolló en el trabajo de grado de maestría de Nestor Paipa (Universidad Distrital Francisco José de Caldas).

## Seguridad y datos

Ver `SECURITY.md`. Este repositorio no debe contener nunca datos de participantes ni credenciales.
