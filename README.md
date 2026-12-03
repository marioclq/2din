# VFD 2DIN

Tema de Spicetify con una extensión de un solo archivo que convierte Spotify en la pantalla VFD multicolor de un
autorradio japonés de 2000 con MiniDisc: una carátula de aluminio y cromo en la franja inferior (pantalla LCD negra con
título en matriz de puntos, analizador de barras o arco, panel de estado con reloj, teclas 3D) y estética VFD en todo Spotify. Sin marca: no hay logos, nombres
ni arte de ningún fabricante. Ver `LICENSE-NOTICE.md`.

## Instalar / quitar

```powershell
.\scripts\install.ps1               # copia, respalda tu config y aplica (REINICIA Spotify)
.\scripts\install.ps1 -DebugPort    # igual, y abre el puerto 9222 para inspeccionar con scripts\cdp.js
.\scripts\uninstall.ps1             # restaura tema, extensiones y flags tal como estaban (REINICIA Spotify)
```

**Aviso:** ambos scripts reinician Spotify y cortan la música que esté sonando.

`install.ps1` guarda el estado previo en `%APPDATA%\spicetify\v2d-backup.json` (una sola vez) y desactiva, sin borrarlas,
las extensiones `pioneerVFDClaude.js` y `pioneerVFDLite.js` para que no se monten dos carátulas. No toca `vfdPet.js`,
`adblock.js` ni ninguna otra extensión. `uninstall.ps1` vuelve a activar lo que estaba activo y restaura el tema anterior.

## Qué hay

| Archivo | Función |
|---|---|
| `Themes\VFD2DIN\user.css` | Estética global y carátula (≤ 40 KB) |
| `Themes\VFD2DIN\color.ini` | Paleta `[VFD2DIN]` |
| `Extensions\vfd2din.js` | Carátula, lógica y canvas (≤ 40 KB); lógica pura exportada para Node |
| `tests\logic.test.js` | Pruebas de la lógica pura (`node --test tests\logic.test.js`) |
| `scripts\install.ps1`, `scripts\uninstall.ps1` | Instalar y restaurar (reinician Spotify) |
| `scripts\cdp.js` | Cliente de depuración: `eval`, `shot`, `perf`, `logs`, `reset` |
| `scripts\dev-sync.ps1` | Copia, refresca y reinicia Spotify; espera a que la extensión monte |
| `scripts\crop.ps1` | Recorta una captura PNG |
| `scripts\measure.ps1` | Tamaños y reglas costosas; sale con 1 si se rompe un presupuesto |

## Carátula y teclas

Panel izquierdo (DIM, LIKE, ANGLE, POWER), pantalla (título y tiempo | analizador | estado y reloj) y fila de teclas
inferior: ⏏ ⏮ ⏯ ⏭ RPT RDM, rodillo de volumen (VOL), EQ, ATT, SRC. Todas con función real; son `button` con
`aria-label` y `data-testid="v2d-<id>"`.

| Tecla | Acción | Indicador |
|---|---|---|
| DIM | Alterna brillo normal / atenuado de la pantalla | LED + `aria-pressed` |
| LIKE | `toggleHeart` | LED |
| ANGLE | Inclina la pantalla (transform `perspective rotateX`) | LED |
| POWER | Pausa + animación de apagado; la pantalla queda en reposo con un reloj HH:MM tenue. Cualquier reproducción vuelve a encender | — |
| ⏏ | Abre o cierra la cola (pulsa el botón nativo de cola; error visible en consola si falta) | — |
| ⏮ anterior / ⏭ siguiente | `back` / `next` | — |
| ⏯ reproducir / pausar | `togglePlay` | tira azul sobre la tecla mientras suena; pictograma pausa |
| RPT | `toggleRepeat` | indicador `RPT` rojo en el panel de estado; `RPT1` si repeat = 2; LED |
| RDM | `toggleShuffle` | indicador `RDM` rojo + LED |
| rodillo VOL | Rueda o arrastre vertical = volumen (paso 0,05); clic = `togglePlay`; flechas ↑↓ con foco | rayas que se desplazan; `VOL nn` o `MUTE` en el panel de estado |
| EQ | Cicla el analizador BARRAS → ARCO → APAGADO; se recuerda (`localStorage` clave `v2d-spec`) | texto ámbar si no está apagado; caja `BARS`/`ARC`/`OFF` en el panel |
| ATT | `toggleMute`; se quita al pulsar otra vez (restaura el volumen anterior) o al mover el volumen | LED rojo |
| SRC | Navega al contexto que suena (`playlist`, `album`, `artist`, `collection/tracks`); sin contexto navegable → mensaje `NO SRC` 1,5 s | — |
| clic en el título | Rota el texto: TÍTULO → ARTISTA → ÁLBUM | etiqueta bajo la barra |
| clic en el tiempo | Alterna transcurrido / restante (`0.01 / 3.45` o `-3.44 / 3.45`) | `-` delante del restante |
| barra de posición | Clic o arrastre = `seek`; flechas ±5 s, Inicio = 0 con foco | relleno amarillo |

El panel de estado muestra además 5 barras de nivel (volumen de la canción, `loudness_max`) y un reloj HH:MM cuyo
separador parpadea al ritmo de cada beat mientras suena con análisis (si no, parpadeo de 1 s).
Todas las teclas y la barra tienen tooltip (`title`) en español.

## Tamaño

Toda la carátula escala con una sola variable en `Themes\VFD2DIN\user.css`:

```css
--v2d-s: 1.45; /* faceplate scale; 1 = original size */
```

Con `1.45` la franja mide unos 255 px de alto (`--v2d-h` = 176 × escala), el título 35 px, el reloj 49 px y las
teclas 40 px o más (objetivo táctil ≥ 24 px). No se ha vuelto a medir tras el rediseño 1DIN. Medido sin desbordes a 1200, 1536 y 2306 px CSS de ancho de ventana; por debajo de unos
1000 px CSS conviene bajar el valor. Tras cambiarlo: `.\scripts\dev-sync.ps1` (instalación con `-DebugPort`) o
`.\scripts\install.ps1`.

## Decisiones de diseño

- **Solo datos reales.** El analizador, el nivel y el tiempo salen de `Spicetify.getAudioData(uri)` y del reproductor.
  No se inventa nada: sin datos (pista local, podcast, error) la pantalla muestra `NO DATA`, `-.--` o `--`, y se
  registra un `console.error` con la URI y el error.
- **Nivel y reloj.** Las 5 barras de nivel salen del `loudness_max` del segmento actual (−60…0 dB → 0…10 → 0…5). El
  separador del reloj conmuta con la paridad del índice de beat.
- **Barras y arco son 12 notas, no Hz.** `pitches` es un cromagrama (12 clases de nota, C a B), no bandas de frecuencia.
  Las barras dibujan cada nota en 2 columnas con 12 segmentos (cian, ámbar, rojo); el arco son 7 anillos por sector y un
  anillo exterior de 48 marcas con el progreso. El nivel es `pitch * gain`.
- **Movimiento barato.** Lo continuo solo toca `opacity` y `transform`; un solo canvas a ≤ 30 fps. Sin `blur` ni
  `backdrop-filter`.
- **Fuente:** `Consolas` (viene con Windows). No se incluyen archivos de fuente.
- **Marcador de estado:** `document.documentElement.dataset.v2d` = `loaded` | `mounted` | `error`.
