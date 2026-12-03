# VFD 2DIN

Spicetify theme + extension: single-row (1DIN-style) faceplate of a year-2000 Japanese head unit as a bottom strip: aluminium housing, black LCD, 3D keys, plus a VFD look across the whole app. Windows 11, PowerShell 7, Node v24.15.0, Spicetify 2.45.1. No PHP, no Docker, no git repo here.

## Layout
- `Themes\VFD2DIN\` `user.css` + `color.ini`; `Extensions\vfd2din.js` (single file, no build; pure logic exported for tests).
- CSS/DOM prefix `v2d-` (classes, ids, CSS variables, `data-testid`). Marker: `document.documentElement.dataset.v2d` = `loaded` | `mounted` | `error`.
- Sibling projects `..\claude\`, `..\opencode\`, `..\pet\` are read-only references. Do not edit them. `install.ps1` disables `pioneerVFDClaude.js` and `pioneerVFDLite.js`; `uninstall.ps1` restores whatever the backup lists. Never touch `vfdPet.js` or `adblock.js`.
- No brand or model names anywhere (UI, code, comments, file names).

## Commands
- Tests: `node --test tests\logic.test.js` (26 must pass).
- Sizes and costly-rule counts: `.\scripts\measure.ps1` (exits 1 if a budget is broken).
- Install / restore: `.\scripts\install.ps1 [-DebugPort]`, `.\scripts\uninstall.ps1`. Both **restart Spotify** (cuts the user's music): warn first.
- Dev loop: `.\scripts\dev-sync.ps1` (needs `-DebugPort` install). Inspect: `node scripts\cdp.js eval|shot|perf|logs|reset`. Crop: `scripts\crop.ps1`.

## Rules learned the hard way (verified)
- `spicetify config extensions X` appends, `X-` removes. `spotify_launch_flags` must be written in `config-xpui.ini`.
- Never run `spicetify config` with two keys to read them: it SETS the first key to the second word. Read `%APPDATA%\spicetify\config-xpui.ini` instead.
- Never `Page.reload` over CDP; never `shot` with `clip` (hangs). A minimized Spotify window invalidates screenshots and perf: ask the user to restore it.
- A Spotify window covered by other windows reports `visibilityState: "hidden"`: CSS animations/transitions freeze and timers are throttled, so animations cannot be judged then (the canvas loop stops by design).
- `spicetify refresh -e` refreshes extensions ONLY; theme CSS/colors need plain `spicetify refresh` (dev-sync runs both).
- After `spicetify apply`/restart, Spotify 1.2.89 can come up blank: Spicetify's `_renderNavLinks` throws "reading 'useReducer'" and React never mounts (`#main` empty). It is a race in Spicetify, not this theme: `spicetify restart` once fixes it.
- `Spicetify.Player.setMute(false)` can leave the volume near 0 (seen 0.80 -> 0.024); the mute (ATT) key restores the pre-mute volume.
- Native `[data-testid=control-button-queue]` appears a few seconds after mount; QUEUE throws if pressed before it exists.
- `getProgress()` throws while Spotify boots; wait for it.
- Do not run buttons that change the user's music/library (next, like, queue) without telling them.
- Budget: CSS <= 40 KB, JS <= 40 KB, no `blur`/`backdrop-filter`, continuous animation only on `opacity`/`transform`, one canvas at <= 30 fps.
- Errors fail loudly with input data; no silent fallbacks (`NO DATA`, `-.--`, `--` are visible states, not hidden ones).
- Close the debug port when done: `.\scripts\install.ps1` without `-DebugPort`.
- No commits unless asked.
