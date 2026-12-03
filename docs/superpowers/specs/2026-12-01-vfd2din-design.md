# VFD 2DIN — Diseño

Fecha: 2026-12-01 · Estado: decisiones aprobadas por el usuario en chat; el usuario delegó el resto del diseño y la implementación.
Referencia visual: autorradio japonés 2DIN de 2000 con MiniDisc (foto frontal del usuario y video de 60 s del modelo hermano).
**Sin marca**: ni el nombre del fabricante ni el del modelo aparecen en la interfaz, el código ni los nombres de archivo.

## Objetivo

Tema de Spicetify + una extensión de un solo archivo que convierte Spotify en la pantalla VFD multicolor de ese autorradio:
carátula de plata en la franja inferior con su pantalla (arco radial, columna de modos, matriz de puntos, tres medidores)
y estética VFD en todo Spotify.

## Decisiones del usuario (no reabrir)

1. **Solo franja inferior** (no vista 2DIN completa). El arco radial va reducido dentro de la franja.
2. **Estética VFD en todo Spotify** (barra lateral, listas, cabeceras), no solo la carátula.
3. **Medidores: LOUD / BEAT / BAR**, calculados con datos reales del análisis de audio.

## Hechos verificados en vivo (2026-12-01, Spotify 1.2.89.539, Spicetify 2.45.1, por CDP)

- `Spicetify.getAudioData(uri)` responde con `meta, track, bars, beats, sections, segments, tatums`.
  `segments[i]`: `start, duration, confidence, loudness_start, loudness_max_time, loudness_max, loudness_end, pitches[12], timbre[12]`.
  `beats[i]` y `bars[i]`: `start, duration, confidence`. Pista de prueba: 1384 segmentos, 709 beats, 179 bars.
- `pitches` es un cromagrama: 12 clases de nota C…B normalizadas 0–1 (arXiv 2002.00251). **No son bandas de frecuencia**:
  el arco se rotula por notas, no por Hz. `timbre` no tiene semántica documentada por dimensión: no se usa.
- `Spicetify.Player`: `back, next, togglePlay, toggleShuffle, toggleRepeat, toggleHeart, toggleMute, getMute, getVolume,
  setVolume, getRepeat (0/1/2), getShuffle, getHeart, getProgress, getDuration, seek, isPlaying, addEventListener`.
  `Player.data.context.uri` (p. ej. `spotify:playlist:…`), `Player.data.index.itemIndex` (posición en el contexto, base 0),
  `Player.data.item.{name, uri, album.name, artists[].name, isLocal}`.
- DOM: existen `.Root__now-playing-bar` (div), `.Root__nav-bar`, `.Root__right-sidebar`, `.Root__main-view`,
  `.Root__globalNav`, `.Root__top-container`, `[data-testid=now-playing-widget]`, `[data-testid=control-button-playpause]`.
  En la portada no hay `.main-trackList-*` ni `.main-entityHeader-title`: se comprueban en una lista durante la verificación.
- El usuario tiene `current_theme = marketplace` (tema LiquidMusic vía `theme.js` de Marketplace) y las extensiones
  `vfdPet.js`, `adblock.js`. La instalación debe guardar y restaurar todo eso, y no tocar `vfdPet.js`.

## Arquitectura (mismo enfoque que el tema anterior del usuario, ya probado)

Proyecto nuevo `VFD\2din\`, hermano de `claude\`. Prefijo de clases, ids y `data-testid`: `v2d-`.

| Archivo | Función |
|---|---|
| `Themes\VFD2DIN\color.ini` | Paleta `[VFD2DIN]` |
| `Themes\VFD2DIN\user.css` | Estética global + carátula; ≤ 40 KB |
| `Extensions\vfd2din.js` | Carátula, lógica, canvas; ≤ 36 KB; lógica pura exportada para Node |
| `tests\logic.test.js` | `node --test` sobre la lógica pura |
| `scripts\install.ps1`, `uninstall.ps1`, `dev-sync.ps1`, `measure.ps1`, `cdp.js`, `crop.ps1` | Adaptados de `claude\scripts\` |
| `README.md`, `CLAUDE.md`, `LICENSE-NOTICE.md` | Documentación del proyecto |

Los scripts se **copian y adaptan** (no se extraen a común: tocaría proyectos que el usuario no pidió cambiar).

## Paleta (muestreada de la foto del usuario, zona de pantalla, píxeles saturados agrupados por tono)

| Token | Hex | Origen |
|---|---|---|
| `--v2d-glass` | `#06080b` | negro del vidrio |
| `--v2d-cyan` | `#5ef0e4` | segmentos principales (núcleo medido `#a6efe9`, halo más saturado) |
| `--v2d-cyan-dim` | `#1f8f8a` | texto secundario |
| `--v2d-blue` | `#3584d1` | medido |
| `--v2d-yellow` | `#dcd846` | medido (`#d8de43`/`#dad546`) |
| `--v2d-red` | `#d66849` | medido |
| `--v2d-ghost` | `rgba(94,240,228,.07)` | segmentos apagados visibles |
| `--v2d-chrome` | `#b8bbbf` / `#8d9196` / `#5d6166` | plata de la carátula |

## La franja (carátula)

Altura `--v2d-h: 194px`, ancho completo. Reemplaza visualmente el contenido de `.Root__now-playing-bar`; el reproductor
nativo queda vivo con `opacity:0; pointer-events:none` (las extensiones de letras se enganchan ahí).

```
+--------------------------------------------------------------------------------------------------+
|[DIM ] +--------------------------------------------------------------------------------+ [QUEUE]|
|[ ▬ ]  | [REP ]  PL  TRACK 11  TITLE DOT-MATRIX ROW ............        |  ◠ LOUD -9    | [ANGLE]|
|[ ▬ ]  | [SHUF]                       3.42                              |  ◠ BEAT  2    | [POWER]|
|[ ▬ ]  | [LIKE]        .-''''''''''''-.  (arco: 12 notas x 7 anillos)  |  ◠ BAR 104    |        |
|[SPECT]|  POSITION    (   VOL 80     )  anillo exterior = progreso     |               |        |
|       +--------------------------------------------------------------------------------+        |
| [GO TO SOURCE][TEXT][TIME]   [⏮][⏯][=== rodillo ===][⏭][ATT]                                    |
+--------------------------------------------------------------------------------------------------+
```

### Teclas (SUPERADO por el rediseño 1DIN 2026-12-02, ver el final; todas con función real; `button` con `aria-label` y `data-testid="v2d-<id>"`)

| Tecla | Acción | Indicador |
|---|---|---|
| DIM | Alterna brillo normal / atenuado de la pantalla | LED + `aria-pressed` |
| REPEAT | `toggleRepeat` | caja REP encendida; `RPT1` si repeat = 2; LED verde de la tecla |
| SHUFFLE | `toggleShuffle` | caja SHUF + LED |
| LIKE | `toggleHeart` | caja LIKE + LED |
| SPECTRUM | Espectro encendido/apagado (apagado: solo segmentos fantasma; ahorra CPU) | LED |
| QUEUE | Abre o cierra la cola (pulsa el botón nativo de cola; error visible en consola si falta) | — |
| ANGLE | Inclina la pantalla (transform `perspective rotateX`), como el ángulo del equipo | LED |
| POWER | Pausa + animación de apagado; la pantalla queda en reposo con un reloj HH:MM tenue. Cualquier reproducción vuelve a encender | — |
| GO TO SOURCE | Navega al contexto que suena (`playlist`, `album`, `artist`, `collection/tracks`); sin contexto navegable → mensaje `NO SRC` 1,5 s | — |
| TEXT | Rota la fila de matriz: TÍTULO → ARTISTA → ÁLBUM | etiqueta en pantalla |
| TIME | Alterna tiempo transcurrido / restante | `-` delante del tiempo restante |
| ⏮ anterior / ⏭ siguiente | `back` / `next` | — |
| ⏯ reproducir / pausar | `togglePlay` | la tecla se ilumina (pictograma pausa) mientras suena |
| rodillo (centro) | Rueda o arrastre vertical = volumen (paso 0,05); clic = `togglePlay`; flechas ↑↓ con foco | rayas que se desplazan al girar |
| silencio (ATT) | `toggleMute`; se quita al pulsar otra vez (restaura el volumen anterior) o al mover el volumen | `MUTE` en el centro del arco |
| barra de posición | Clic o arrastre = `seek` a esa posición; flechas ±5 s, Inicio = 0 con foco | relleno amarillo + tiempo restante a la derecha |

Todas las teclas y la barra tienen tooltip (`title`) en español.

Rediseño 2026-12-02: transporte central con pictogramas, barra de posición, teclas rotuladas (aprobado por el usuario).

### Pantalla (SUPERADA por el rediseño 1DIN 2026-12-02)

- **Columna izquierda**: cajas REP / SHUF / LIKE alineadas con las teclas 1–3 (así está el equipo), más un pictograma
  POSITION fijo (dos asientos, amarillo). El pictograma es parte de la pantalla, no un control.
- **Fila superior**: etiqueta de fuente de 2 letras según el tipo de contexto (`PL` playlist, `AL` album, `AR` artist,
  `LK` collection/canciones guardadas, `PC` show/episode, `LO` pista local, `--` otro), `TRACK n` (`itemIndex+1`;
  `--` si no hay), y la fila de matriz de puntos con el texto elegido con la tecla TEXT; desplazamiento por pasos si no cabe.
- **Tiempo grande** `m.ss` (estilo del equipo `3 0.13` → `3.42`), cian con resplandor.
- **Arco** (canvas, semicírculo): 12 sectores = 12 clases de nota (C a B, rótulos diminutos opcionales), 7 anillos por
  sector. Nivel del sector = `pitch * gain`, con `gain = clamp((loudness_max + 60)/60)` (fórmula del tema anterior,
  probada por tests). Cuantizado a anillos enteros, sin interpolación de dibujo (VFD salta). Retención de pico por sector
  (un segmento más claro, decae). Anillos apagados dibujados en `--v2d-ghost`. Colores por anillo: interiores cian,
  intermedios azules, el último amarillo, pico blanco-cian. **Anillo exterior** de 48 marcas = progreso de la pista.
  **Centro**: `VOL nn` (0–100, volumen lineal de Spotify; no se inventan dB) o `MUTE`.
- **Medidores** (DOM + CSS, semicírculos de 10 segmentos con máscara cónica):
  - `LOUD`: `loudness_max` del segmento actual, rango −60…0 dB → 0–10 segmentos; número entero en dB.
  - `BEAT`: pulso que salta a 10 al empezar cada beat y decae; número = beat dentro del compás (1…n, contado por los
    beats cuyo `start` cae en el bar actual).
  - `BAR`: pulso en cada compás; número = índice de compás (base 1).
- **Sin datos** (pista local, podcast, error): fila superior `NO DATA`, arco y medidores solo fantasmas,
  `console.error` con URI y error. No se inventa nada.

## Animaciones

Todas por pasos (`steps()`), como un VFD real. Continuas solo en `opacity`/`transform`; el canvas a ≤ 30 fps.

| Evento | Secuencia | Fuente |
|---|---|---|
| Encendido (al montar y al volver de POWER) ~2,4 s | 0–150 ms autotest: todos los segmentos encendidos · apagado 150 ms · aparece fuente · cajas izquierdas por tandas (80 ms c/u) · `TRACK --` · tiempo `-.--` que se llena de izquierda a derecha · anillos del arco se encienden del centro hacia fuera · medidores barren 0→10→valor | Verificado en el video (cuadros 0–2,4 s a 10 fps) |
| Reproducción | arco y medidores saltan por anillos; picos retenidos | Verificado en el video |
| Cambio de pista | la matriz parpadea `-- --` dos veces (2×120 ms) y el texto nuevo se escribe carácter a carácter (30 ms/car); el tiempo vuelve a `0.00`; el arco cae a 0 | Inferido (el video no lo muestra) |
| Volumen | el centro del arco brilla 600 ms; las rayas del rodillo se desplazan | Inferido |
| Apagado (POWER) | el arco se apaga de fuera hacia dentro, luego textos por tandas inversas; queda reloj tenue | Inferido |
| Tecla | hundimiento 1 px (transform) + LED | Inferido |

`prefers-reduced-motion: reduce`: sin encendido/apagado animados, sin desplazamiento de texto (se recorta con elipsis),
sin parpadeo; el espectro sigue (es dato) pero a 10 fps.

## Estética global

Fondo `--v2d-glass` con rejilla de puntos estática muy tenue (gradiente, sin animación); texto cian, secundario cian
tenue; títulos de entidad en amarillo con resplandor (`text-shadow` solo en títulos, reloj y tiempo); acentos azules;
filas y tarjetas con borde fantasma y hover que "enciende" el borde; scrollbars de plata; fuente `Consolas` (incluida en
Windows; no se distribuyen fuentes). Selectores con la misma técnica probada del tema anterior (`:root:root *` para la
fuente).

## Rendimiento y errores

- Presupuesto: CSS ≤ 40 KB, JS ≤ 40 KB, sin `blur`/`backdrop-filter`, un canvas ≤ 30 fps que se detiene con la ventana
  oculta, en pausa sin animación pendiente, o con SA apagado.
- CPU en reproducción medida con `cdp.js perf 10` contra el tema actual del usuario; objetivo ≤ +3 puntos (meta, no
  resultado).
- Fallar explícito: funciones puras lanzan con los datos de entrada; `waitFor` lanza con la etiqueta; `start()` registra
  el error con `console.error` y marca `dataset.v2d = "error"` (no se traga). Progreso inválido (Liked Songs, valor tipo
  `Date.now()`): tiempo `-.--` y `console.warn` con valores.

## Instalación

`install.ps1 [-DebugPort]`: copia, guarda en `%APPDATA%\spicetify\v2d-backup.json` (una sola vez) tema, esquema,
extensiones, flags; desactiva sin borrar `pioneerVFDClaude.js` y `pioneerVFDLite.js` si estuvieran; no toca
`vfdPet.js` ni `adblock.js`; aplica. `uninstall.ps1`: restaura todo del backup. Ambos reinician Spotify.

## Pruebas

- Unitarias (`node --test`): tiempo, progreso válido, búsqueda binaria, niveles del arco cuantizados, pico, medidores
  (LOUD, beat dentro del compás, índice de bar), fuente por URI, ruta de navegación por URI, texto por modo.
- En vivo por CDP: montaje (`dataset.v2d = "mounted"`), cada tecla cambia el estado esperado (las que alteran la
  música se avisan al usuario), capturas a ventana completa, `perf`, logs sin errores, una página de playlist para los
  selectores `main-trackList-*`.

## Rediseño 1DIN 2026-12-02

Aprobado por el usuario a partir de una imagen de referencia (sin marcas): carcasa de aluminio cepillado con borde
cromado, pantalla LCD negra con bisel interior, teclas 3D abajo. Sustituye las tablas de teclas y la pantalla 2DIN de arriba.

- **Disposición**: panel izquierdo `DISPLAY` con DIM, LIKE, ANGLE, POWER; pantalla en tres zonas separadas por divisores
  cian (info | analizador | estado); fila inferior de teclas ⏏ ⏮ ⏯ ⏭ RPT RDM, rodillo VOL en un hueco, EQ, ATT, SRC.
  `--v2d-h` base 176 (unos 255 px con escala 1,45).
- **Info**: glifo de estado (▶ al sonar, ❚❚ en pausa), título en matriz de puntos (clic = rotar título/artista/álbum),
  tiempo `0.01 / 3.45` (clic = transcurrido/restante), barra de posición (sin cambios) y etiquetas `PL`, `TRACK n`, texto.
- **Analizador** (EQ cicla BARS → ARC → OFF, recordado en `localStorage` `v2d-spec`; un valor guardado desconocido lanza
  un error): BARS = 12 notas x 2 columnas, 12 segmentos (filas 0-7 cian, 8-9 ámbar, 10-11 rojo) con retención de pico;
  ARC = el arco radial anterior; OFF = solo fantasmas y el bucle de dibujo se detiene.
- **Estado**: caja con el modo, indicadores RPT/RDM (rojos al encender), 5 barras de nivel (`levelBars` sobre
  `loudMeter`), `VOL nn`/`MUTE` y reloj HH:MM inclinado con separador que late con cada beat.
- **Teclas**: grafito con luz arriba y sombra abajo; ⏯ es la más ancha, con tira azul encendida solo al sonar; EQ en ámbar
  si el analizador está activo; LED rojo en ATT si hay silencio.
- **Presupuesto**: JS ≤ 40960 B, CSS ≤ 40960 B. Pruebas: 26.
