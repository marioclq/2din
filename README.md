# VFD 2DIN

Tema de Spicetify con una extensión de un solo archivo que convierte Spotify en la pantalla VFD multicolor de un
autorradio japonés 2DIN de 2000 con MiniDisc: una carátula plateada en la franja inferior (arco radial de notas,
columna de modos, matriz de puntos y tres medidores) y estética VFD en todo Spotify. Sin marca: no hay logos, nombres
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
| `Extensions\vfd2din.js` | Carátula, lógica y canvas (≤ 36 KB); lógica pura exportada para Node |
| `tests\logic.test.js` | Pruebas de la lógica pura (`node --test tests\logic.test.js`) |
| `scripts\install.ps1`, `scripts\uninstall.ps1` | Instalar y restaurar (reinician Spotify) |
| `scripts\cdp.js` | Cliente de depuración: `eval`, `shot`, `perf`, `logs`, `reset` |
| `scripts\dev-sync.ps1` | Copia, refresca y reinicia Spotify; espera a que la extensión monte |
| `scripts\crop.ps1` | Recorta una captura PNG |
| `scripts\measure.ps1` | Tamaños y reglas costosas; sale con 1 si se rompe un presupuesto |

## Teclas

Todas con función real; son `button` con `aria-label` y `data-testid="v2d-<id>"`.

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

## Tamaño

Toda la carátula escala con una sola variable en `Themes\VFD2DIN\user.css`:

```css
--v2d-s: 1.45; /* faceplate scale; 1 = original size */
```

Con `1.45` la franja mide unos 281 px de alto, las etiquetas 13 px, el título 20 px, el tiempo 49 px y las teclas 29 px
(objetivo táctil ≥ 24 px). Medido sin desbordes a 1200, 1536 y 2306 px CSS de ancho de ventana; por debajo de unos
1000 px CSS conviene bajar el valor. Tras cambiarlo: `.\scripts\dev-sync.ps1` (instalación con `-DebugPort`) o
`.\scripts\install.ps1`.

## Decisiones de diseño

- **Solo datos reales.** El arco, los medidores y el tiempo salen de `Spicetify.getAudioData(uri)` y del reproductor.
  No se inventa nada: sin datos (pista local, podcast, error) la pantalla muestra `NO DATA`, `-.--` o `--`, y se
  registra un `console.error` con la URI y el error.
- **LOUD / BEAT / BAR.** `LOUD` es el `loudness_max` del segmento actual (−60…0 dB, número entero en dB). `BEAT` es un
  pulso que salta al empezar cada beat y decae; el número es el beat dentro del compás. `BAR` pulsa en cada compás; el
  número es el índice de compás (base 1).
- **El arco son 12 notas, no Hz.** `pitches` es un cromagrama (12 clases de nota, C a B), no bandas de frecuencia. Cada
  sector es una clase de nota y el nivel es `pitch * gain`. El anillo exterior de 48 marcas es el progreso de la pista.
- **Movimiento barato.** Lo continuo solo toca `opacity` y `transform`; un solo canvas a ≤ 30 fps. Sin `blur` ni
  `backdrop-filter`.
- **Fuente:** `Consolas` (viene con Windows). No se incluyen archivos de fuente.
- **Marcador de estado:** `document.documentElement.dataset.v2d` = `loaded` | `mounted` | `error`.
