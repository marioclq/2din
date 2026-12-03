// vfd2din.js - VFD 1DIN faceplate for Spicetify.
// Pure logic first (exported for node --test), then the Spicetify runtime.
(function () {
  "use strict";

  // ==== PURE LOGIC ====
  const NOTES = 12;
  const RINGS = 7;
  const BAR_ROWS = 12;
  const METER_SEGS = 10;
  const PROGRESS_TICKS = 48;
  const BOOT_MS = 2400;
  const OFF_MS = 600;
  const MODES = ["TITLE", "ARTIST", "ALBUM"];

  function clamp01(v) {
    return Math.min(1, Math.max(0, v));
  }

  function formatClock(ms) {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`formatClock: invalid ms=${ms}`);
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}.${String(total % 60).padStart(2, "0")}`;
  }

  // Spicetify returns a Date.now()-sized progress for Liked Songs; callers show "-.--" when invalid.
  function playbackTimes(progMs, durMs) {
    const valid = Number.isFinite(progMs) && Number.isFinite(durMs) && durMs > 0 && progMs >= 0 && progMs <= durMs + 2000;
    return { valid, progMs: valid ? Math.min(progMs, durMs) : progMs, durMs };
  }

  function findIndexAt(list, tSec) {
    if (!Array.isArray(list) || list.length === 0) throw new RangeError(`findIndexAt: empty list (t=${tSec})`);
    if (!Number.isFinite(tSec)) throw new RangeError(`findIndexAt: invalid t=${tSec}`);
    let lo = 0;
    let hi = list.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].start <= tSec) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  function loudGain(db) {
    if (!Number.isFinite(db)) throw new TypeError(`loudGain: invalid loudness=${db}`);
    return clamp01((db + 60) / 60);
  }

  // pitches is a 12-class chroma vector (C..B), not frequency bands.
  function arcLevels(segment, rings = RINGS) {
    if (!segment || !Array.isArray(segment.pitches) || segment.pitches.length !== NOTES) {
      throw new TypeError(`arcLevels: segment needs ${NOTES} pitches: ${JSON.stringify(segment)}`);
    }
    if (!Number.isFinite(segment.loudness_max)) {
      throw new TypeError(`arcLevels: invalid loudness_max in ${JSON.stringify(segment)}`);
    }
    const g = loudGain(segment.loudness_max);
    return segment.pitches.map((p) => {
      if (!Number.isFinite(p)) throw new TypeError(`arcLevels: invalid pitch ${p} in ${JSON.stringify(segment.pitches)}`);
      return Math.round(clamp01(p) * g * rings);
    });
  }

  function decay(prev, target, k) {
    return Math.max(target, prev * k);
  }

  function meterSegs(v01, segs = METER_SEGS) {
    return Math.round(clamp01(v01) * segs);
  }

  function loudMeter(db) {
    return { segs: meterSegs(loudGain(db)), text: String(Math.round(db)) };
  }

  function barBeat(beats, bars, tSec) {
    const barIdx = findIndexAt(bars, tSec);
    const beatIdx = findIndexAt(beats, tSec);
    if (barIdx < 0 || beatIdx < 0) return { bar: 0, beat: 0, barIdx, beatIdx };
    const barStart = bars[barIdx].start - 0.05;
    if (beats[beatIdx].start < barStart) return { bar: barIdx + 1, beat: 0, barIdx, beatIdx };
    let first = beatIdx;
    while (first > 0 && beats[first - 1].start >= barStart) first--;
    return { bar: barIdx + 1, beat: beatIdx - first + 1, barIdx, beatIdx };
  }

  const COLLECTION = /:collection(:|$)/;

  function sourceLabel(uri, isLocal) {
    if (isLocal) return "LO";
    if (typeof uri !== "string" || !uri.startsWith("spotify:")) return "--";
    if (COLLECTION.test(uri)) return "LK";
    const map = { playlist: "PL", album: "AL", artist: "AR", show: "PC", episode: "PC" };
    return map[uri.split(":")[1]] || "--";
  }

  function contextPath(uri) {
    if (typeof uri !== "string") return null;
    if (COLLECTION.test(uri)) return "/collection/tracks";
    const m = /^spotify:(playlist|album|artist|show):([A-Za-z0-9]+)$/.exec(uri);
    return m ? `/${m[1]}/${m[2]}` : null;
  }

  function modeText(mode, item) {
    if (!item) return "NO DISC";
    let text;
    switch (mode) {
      case 0: text = item.name; break;
      case 1: text = (item.artists || []).map((a) => a.name).join(", "); break;
      case 2: text = item.album && item.album.name; break;
      default: throw new RangeError(`modeText: unknown mode=${mode}`);
    }
    return text ? String(text) : "--";
  }

  function trackNumber(index) {
    return index && Number.isInteger(index.itemIndex) && index.itemIndex >= 0 ? String(index.itemIndex + 1) : "--";
  }

  function volumeText(vol, muted) {
    if (!Number.isFinite(vol) || vol < 0 || vol > 1.0001) throw new RangeError(`volumeText: invalid vol=${vol}`);
    return muted ? "MUTE" : `VOL ${Math.round(vol * 100)}`;
  }

  function progressTicks(progMs, durMs, ticks = PROGRESS_TICKS) {
    const t = playbackTimes(progMs, durMs);
    if (!t.valid) throw new RangeError(`progressTicks: invalid progMs=${progMs} durMs=${durMs}`);
    return Math.floor((t.progMs / t.durMs) * ticks);
  }

  function standbyClock(date) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  // Power-on as seen on the unit: 150 ms all-segment self-test, dark, then rings light centre-out (1500-2300 ms).
  function bootRings(elapsedMs, rings = RINGS) {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new RangeError(`bootRings: invalid elapsedMs=${elapsedMs}`);
    if (elapsedMs >= BOOT_MS) return null;
    if (elapsedMs < 150) return rings;
    if (elapsedMs < 1500) return 0;
    return Math.min(rings, Math.floor(((elapsedMs - 1500) / 800) * (rings + 1)));
  }

  function offRings(elapsedMs, rings = RINGS) {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new RangeError(`offRings: invalid elapsedMs=${elapsedMs}`);
    return Math.max(0, rings - Math.floor((elapsedMs / OFF_MS) * (rings + 1)));
  }

  function seekFraction(clientX, left, width) {
    if (![clientX, left, width].every(Number.isFinite) || !(width > 0)) {
      throw new RangeError(`seekFraction: invalid clientX=${clientX} left=${left} width=${width}`);
    }
    return clamp01((clientX - left) / width);
  }

  function seekStepMs(progMs, durMs, deltaMs) {
    const t = playbackTimes(progMs, durMs);
    if (!t.valid || !Number.isFinite(deltaMs)) throw new RangeError(`seekStepMs: invalid progMs=${progMs} durMs=${durMs} deltaMs=${deltaMs}`);
    return Math.min(t.durMs, Math.max(0, t.progMs + deltaMs));
  }

  const SPEC_MODES = ["BARS", "ARC", "OFF"];

  function nextSpecMode(mode) {
    const i = SPEC_MODES.indexOf(mode);
    if (i < 0) throw new RangeError(`nextSpecMode: unknown mode=${mode}`);
    return SPEC_MODES[(i + 1) % SPEC_MODES.length];
  }

  function levelBars(segs10, bars = 5) {
    if (!Number.isInteger(segs10) || segs10 < 0 || segs10 > 10) throw new RangeError(`levelBars: invalid segs10=${segs10}`);
    return Math.round((segs10 / 10) * bars);
  }

  function timePair(progMs, durMs, remaining) {
    const t = playbackTimes(progMs, durMs);
    if (!t.valid) return "-.-- / -.--";
    return `${remaining ? "-" + formatClock(t.durMs - t.progMs) : formatClock(t.progMs)} / ${formatClock(t.durMs)}`;
  }

  const api = {
    NOTES, RINGS, METER_SEGS, PROGRESS_TICKS, BOOT_MS, OFF_MS, MODES, SPEC_MODES, nextSpecMode, levelBars, timePair,
    clamp01, formatClock, playbackTimes, findIndexAt, loudGain, arcLevels, decay, meterSegs, loudMeter,
    barBeat, sourceLabel, contextPath, modeText, trackNumber, volumeText, progressTicks, standbyClock,
    bootRings, offRings, seekFraction, seekStepMs,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  // ==== SPICETIFY RUNTIME ====
  if (typeof Spicetify === "undefined") return;
  const root = document.documentElement;
  root.dataset.v2d = "loaded";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const VOL_STEP = 0.05;
  const SPEC_KEY = "v2d-spec";

  const state = {
    analysis: null, analysisUri: null, noData: false,
    levels: new Float32Array(NOTES), peaks: new Float32Array(NOTES),
    specMode: "BARS", lvlN: -1, dim: false, angle: false, off: false, mode: 0, remaining: false,
    seekDrag: false, seekHoldUntil: 0, uri: undefined, vol: null, preMuteVol: null, warnedUri: null, rollY: 0, lastTicks: -1,
    booting: false, bootStart: -1, offStart: -1, rafId: 0, lastDraw: 0, animating: false,
    timers: { type: 0, blink: 0, flash: 0, msg: 0, boot: [] },
  };

  // -- dom --
  async function waitFor(fn, label, timeoutMs = 20000) {
    const t0 = Date.now();
    let lastErr = null;
    while (Date.now() - t0 < timeoutMs) {
      try {
        const v = fn();
        if (v) return v;
      } catch (e) {
        lastErr = e; // Spotify internals throw while booting; keep polling, report the last one on timeout.
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`vfd2din: timed out waiting for ${label}${lastErr ? `: ${lastErr.message}` : ""}`);
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Constant pictogram markup for the icon keys, no external data.
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    prev: svg("M6 5h2v14H6zM20 5v14L9 12z"),
    next: svg("M16 5h2v14h-2zM4 5v14l11-7z"),
    play: `<span class="v2d-ic-play">${svg("M7 4v16l13-8z")}</span><span class="v2d-ic-pause">${svg("M6 4h4v16H6zM14 4h4v16h-4z")}</span>`,
    eject: svg("M5 15h14v2H5zM12 5l7 8H5z"),
  };

  function key(id, label, aria, extra, tip) {
    const b = el("button", extra ? `v2d-key ${extra}` : "v2d-key", label);
    b.type = "button";
    b.setAttribute("aria-label", aria);
    b.setAttribute("data-testid", `v2d-${id}`);
    if (tip) b.title = tip;
    return b;
  }

  // Toggle key: LED on the left, label in its own span so no text update can remove the LED.
  function tog(id, label, aria, tip) {
    const b = key(id, "", aria, "v2d-key-tog", tip);
    b.append(el("span", "v2d-led"), el("span", "v2d-key-txt", label));
    return b;
  }

  function iconKey(id, aria, icon, tip, extra) {
    const b = key(id, "", aria, extra, tip);
    b.innerHTML = icon; // constant ICON markup, no external data
    return b;
  }

  function clearTextTimers() {
    clearTimeout(state.timers.blink);
    clearInterval(state.timers.type);
    clearTimeout(state.timers.msg);
  }

  function setText(n, s) {
    if (n.textContent !== s) n.textContent = s;
  }

  function pressed(b, v) {
    b.setAttribute("aria-pressed", v ? "true" : "false");
  }

  function buildFace() {
    const ui = {};
    const face = el("div", "v2d-face");
    face.setAttribute("role", "group");
    face.setAttribute("aria-label", "VFD 1DIN player");

    const side = el("div", "v2d-side");
    ui.dspl = tog("dim", "DIM", "Dim display", "Atenuar la pantalla");
    ui.like = tog("like", "LIKE", "Like", "Me gusta");
    ui.angle = tog("angle", "ANGLE", "Tilt display", "Inclinar la pantalla");
    ui.off = key("off", "POWER", "Power off", null, "Apagar (pausa). Reproduce para encender");
    side.append(el("span", "v2d-cap", "DISPLAY"), ui.dspl, ui.like, ui.angle, ui.off);

    ui.glass = el("div", "v2d-glass");
    const info = el("div", "v2d-info");
    const top = el("div", "v2d-top");
    ui.state = el("span", "v2d-state");
    ui.state.innerHTML = ICON.play; // constant ICON markup, no external data
    ui.mode = el("button", "v2d-titlebtn");
    ui.mode.type = "button";
    ui.mode.setAttribute("data-testid", "v2d-text");
    ui.mode.title = "Texto: título / artista / álbum";
    ui.mtx = el("span", "v2d-mtx");
    ui.mtxText = el("span", "v2d-mtx-text", "");
    ui.mtx.append(ui.mtxText);
    ui.mode.append(ui.mtx);
    top.append(ui.state, ui.mode);
    ui.ti = el("button", "v2d-timebtn", "-.-- / -.--");
    ui.ti.type = "button";
    ui.ti.setAttribute("data-testid", "v2d-time");
    ui.ti.title = "Tiempo transcurrido / restante";
    ui.seek = el("div", "v2d-seekbar");
    ui.seek.tabIndex = 0;
    ui.seek.setAttribute("role", "slider");
    ui.seek.setAttribute("aria-label", "Song position");
    ui.seek.setAttribute("aria-valuemin", "0");
    ui.seek.setAttribute("data-testid", "v2d-seekbar");
    ui.seek.title = "Posición: clic o arrastra; flechas ±5 s";
    ui.seek.append(el("span", "v2d-seekbar-fill"));
    const seekRow = el("div", "v2d-seekrow");
    seekRow.append(ui.seek);
    const labels = el("div", "v2d-labels");
    ui.src = el("span", "v2d-src", "--");
    ui.trk = el("span", "v2d-trk", "TRACK --");
    ui.modeLbl = el("span", "v2d-mode-lbl", MODES[0]);
    labels.append(ui.src, ui.trk, ui.modeLbl);
    info.append(top, ui.ti, seekRow, labels);

    ui.spec = el("div", "v2d-spec");
    ui.canvas = el("canvas", "v2d-arc");
    ui.spec.append(ui.canvas);

    const status = el("div", "v2d-status");
    const s1 = el("div", "v2d-stat1");
    ui.modebox = el("span", "v2d-modebox", state.specMode);
    ui.indRep = el("span", "v2d-ind", "RPT");
    ui.indShuf = el("span", "v2d-ind", "RDM");
    s1.append(ui.modebox, ui.indRep, ui.indShuf);
    const s2 = el("div", "v2d-lvlrow");
    ui.level = el("span", "v2d-level");
    ui.lvl = [];
    for (let i = 0; i < 5; i++) {
      const b = el("span", "v2d-lvl");
      b.style.setProperty("--v2d-i", String(i));
      ui.lvl.push(b);
      ui.level.append(b);
    }
    ui.vol = el("span", "v2d-vol", "VOL --");
    s2.append(ui.level, ui.vol);
    ui.clock = el("div", "v2d-clock");
    ui.clkH = el("span", "", "--");
    ui.colon = el("span", "v2d-colon", ":");
    ui.clkM = el("span", "", "--");
    ui.clock.append(ui.clkH, ui.colon, ui.clkM);
    status.append(s1, s2, ui.clock);
    ui.standby = el("div", "v2d-standby", "");
    ui.glass.append(info, el("div", "v2d-div"), ui.spec, el("div", "v2d-div"), status, ui.standby);

    const keys = el("div", "v2d-keys");
    ui.open = iconKey("open", "Toggle queue", ICON.eject, "Abrir o cerrar la cola");
    ui.prev = iconKey("prev", "Previous track", ICON.prev, "Anterior");
    ui.play = iconKey("play", "Play or pause", ICON.play, "Reproducir / pausar", "v2d-play");
    ui.next = iconKey("next", "Next track", ICON.next, "Siguiente");
    ui.rep = tog("rep", "RPT", "Repeat", "Repetir: lista / una canción (RPT1)");
    ui.shuf = tog("shuf", "RDM", "Shuffle", "Aleatorio");
    ui.roller = el("div", "v2d-roller");
    ui.roller.title = "Volumen: rueda, arrastra o flechas. Clic: reproducir / pausar";
    ui.roller.tabIndex = 0;
    ui.roller.setAttribute("role", "slider");
    ui.roller.setAttribute("aria-label", "Volume");
    ui.roller.setAttribute("aria-valuemin", "0");
    ui.roller.setAttribute("aria-valuemax", "100");
    ui.roller.setAttribute("data-testid", "v2d-roller");
    ui.stripes = el("span", "v2d-roller-stripes");
    ui.roller.append(ui.stripes);
    const plate = el("div", "v2d-plate");
    plate.append(el("span", "v2d-cap", "VOL"), ui.roller);
    ui.sa = tog("sa", "EQ", "Spectrum mode", "Espectro: barras / arco / apagado");
    ui.sound = tog("sound", "ATT", "Mute (ATT)", "Silencio (ATT): se quita al pulsar otra vez o al mover el volumen");
    ui.source = key("source", "SRC", "Go to playing source", null, "Ir a la lista, álbum o artista que suena");
    const grp = (cls, ...k) => {
      const g = el("div", `v2d-grp ${cls}`);
      g.append(...k);
      return g;
    };
    keys.append(grp("v2d-g-tr", ui.open, ui.prev, ui.play, ui.next), grp("v2d-g-md", ui.rep, ui.shuf), plate, grp("v2d-g-fn", ui.sa, ui.sound, ui.source));

    face.append(side, ui.glass, keys);
    ui.face = face;
    ui.ctx = ui.canvas.getContext("2d");
    if (!ui.ctx) throw new Error("vfd2din: canvas 2d context unavailable");
    return ui;
  }

  function mount(ui, bar) {
    bar.classList.add("v2d-mounted");
    bar.append(ui.face);
    const cs = getComputedStyle(root);
    ui.colors = {};
    for (const name of ["cyan", "blue", "yellow", "amber", "red", "peak", "ghost"]) {
      const v = cs.getPropertyValue(`--v2d-${name}`).trim();
      if (!v) throw new Error(`vfd2din: CSS variable --v2d-${name} is missing (theme VFD2DIN not applied?)`);
      ui.colors[name] = v;
    }
    sizeCanvas(ui);
    root.dataset.v2d = "mounted";
  }

  function sizeCanvas(ui) {
    const w = ui.canvas.offsetWidth;
    const h = ui.canvas.offsetHeight;
    if (!(w > 0 && h > 0)) throw new Error(`vfd2din: canvas has no size w=${w} h=${h}`);
    ui.dpr = Math.max(1, window.devicePixelRatio);
    ui.canvas.width = Math.round(w * ui.dpr);
    ui.canvas.height = Math.round(h * ui.dpr);
  }

  // -- sync --
  function refresh(ui) {
    const P = Spicetify.Player;
    const d = P.data;
    const item = d && d.item;
    const uri = item ? item.uri : null;
    if (uri !== state.uri) {
      state.uri = uri;
      onSongChange(ui);
    }
    if (!state.booting) {
      const t = playbackTimes(P.getProgress(), P.getDuration());
      if (t.valid) {
        if (!state.seekDrag && performance.now() >= state.seekHoldUntil) {
          ui.seek.style.setProperty("--v2d-frac", (t.progMs / t.durMs).toFixed(4));
          ui.seek.setAttribute("aria-valuemax", String(Math.round(t.durMs / 1000)));
          ui.seek.setAttribute("aria-valuenow", String(Math.round(t.progMs / 1000)));
          ui.seek.setAttribute("aria-valuetext", formatClock(t.progMs));
        }
        setText(ui.ti, timePair(t.progMs, t.durMs, state.remaining));
        const ticks = progressTicks(t.progMs, t.durMs);
        if (ticks !== state.lastTicks) {
          state.lastTicks = ticks;
          kick(ui);
        }
      } else {
        setText(ui.ti, timePair(NaN, NaN, state.remaining));
        ui.seek.style.setProperty("--v2d-frac", "0");
        if (item && state.warnedUri !== uri) {
          state.warnedUri = uri;
          console.warn(`vfd2din: invalid progress uri=${uri} progMs=${P.getProgress()} durMs=${P.getDuration()}`);
        }
      }
    }
    const rep = P.getRepeat();
    ui.indRep.classList.toggle("v2d-on", rep > 0);
    setText(ui.indRep, rep === 2 ? "RPT1" : "RPT");
    pressed(ui.rep, rep > 0);
    const sh = P.getShuffle();
    ui.indShuf.classList.toggle("v2d-on", !!sh);
    pressed(ui.shuf, sh);
    const hr = P.getHeart();
    pressed(ui.like, hr);
    const vol = P.getVolume();
    const muted = P.getMute();
    setText(ui.vol, volumeText(vol, muted));
    ui.roller.setAttribute("aria-valuenow", String(Math.round(vol * 100)));
    if (state.vol !== null && Math.abs(vol - state.vol) > 0.001) flashVol(ui);
    state.vol = vol;
    setText(ui.src, sourceLabel(d && d.context && d.context.uri, item && item.isLocal));
    setText(ui.trk, `TRACK ${trackNumber(d && d.index)}`);
    setText(ui.modeLbl, state.noData ? "NO DATA" : MODES[state.mode]);
    ui.face.classList.toggle("v2d-playing", P.isPlaying());
    pressed(ui.dspl, state.dim);
    pressed(ui.sa, state.specMode !== "OFF");
    setText(ui.modebox, state.specMode);
    pressed(ui.angle, state.angle);
    pressed(ui.ti, state.remaining);
    pressed(ui.sound, muted);
    pressed(ui.play, P.isPlaying());
    const clk = standbyClock(new Date());
    setText(ui.clkH, clk.slice(0, 2));
    setText(ui.clkM, clk.slice(3));
    if (state.off) setText(ui.standby, clk);
    if (!state.rafId) applyStatus(ui, analysisAt()); // the loop does it while it runs
  }

  function onSongChange(ui) {
    state.levels.fill(0);
    state.peaks.fill(0);
    loadAnalysis(ui);
    if (!state.booting) typeText(ui, modeText(state.mode, Spicetify.Player.data && Spicetify.Player.data.item));
    kick(ui);
  }

  function typeText(ui, text) {
    clearTextTimers();
    ui.mtx.classList.remove("v2d-scroll", "v2d-blink");
    if (reduced.matches) {
      setText(ui.mtxText, text);
      fitMarquee(ui);
      return;
    }
    void ui.mtx.offsetWidth; // restart the blink animation
    ui.mtx.classList.add("v2d-blink");
    state.timers.blink = setTimeout(() => {
      ui.mtx.classList.remove("v2d-blink");
      const t0 = performance.now();
      state.timers.type = setInterval(() => {
        const n = Math.min(text.length, Math.floor((performance.now() - t0) / 30) + 1);
        setText(ui.mtxText, text.slice(0, n));
        if (n >= text.length) {
          clearInterval(state.timers.type);
          fitMarquee(ui);
        }
      }, 30);
    }, 240);
  }

  function fitMarquee(ui) {
    requestAnimationFrame(() => {
      const text = ui.mtxText.textContent;
      const over = ui.mtxText.scrollWidth - ui.mtx.clientWidth;
      if (over <= 0 || reduced.matches || !text.length) {
        ui.mtx.classList.remove("v2d-scroll");
        return;
      }
      const chW = ui.mtxText.scrollWidth / text.length;
      const n = Math.ceil(over / chW);
      ui.mtx.style.setProperty("--v2d-scroll-dist", `${-n * chW}px`);
      ui.mtx.style.setProperty("--v2d-scroll-n", String(n + 1));
      ui.mtx.classList.add("v2d-scroll");
    });
  }

  function flashVol(ui) {
    clearTimeout(state.timers.flash);
    ui.face.classList.add("v2d-volflash");
    state.timers.flash = setTimeout(() => ui.face.classList.remove("v2d-volflash"), 600);
  }

  function flashMsg(ui, msg) {
    clearTextTimers();
    ui.mtx.classList.remove("v2d-scroll", "v2d-blink");
    setText(ui.mtxText, msg);
    state.timers.msg = setTimeout(() => typeText(ui, modeText(state.mode, Spicetify.Player.data && Spicetify.Player.data.item)), 1500);
  }

  // Spotify reports 0 while muted; ATT resumes from the pre-mute level.
  function currentVolume() { return Spicetify.Player.getMute() && state.preMuteVol !== null ? state.preMuteVol : Spicetify.Player.getVolume(); }

  function setVolume(ui, v) {
    const P = Spicetify.Player;
    const next = clamp01(v);
    const dir = Math.sign(next - currentVolume());
    if (P.getMute()) { P.toggleMute(); state.preMuteVol = null; } // moving the volume leaves ATT
    P.setVolume(next);
    state.rollY = (state.rollY + dir * 2 + 6) % 6; // stripes have a 6 px period: seamless
    ui.stripes.style.setProperty("--v2d-roll", `${state.rollY}px`);
    refresh(ui);
  }

  function bindControls(ui) {
    const P = Spicetify.Player;
    const History = Spicetify.Platform.History;
    const on = (b, fn) => b.addEventListener("click", () => {
      fn();
      refresh(ui);
    });
    on(ui.dspl, () => {
      state.dim = !state.dim;
      ui.face.classList.toggle("v2d-dim", state.dim);
    });
    on(ui.rep, () => P.toggleRepeat());
    on(ui.shuf, () => P.toggleShuffle());
    on(ui.like, () => P.toggleHeart());
    on(ui.sa, () => setSpecMode(ui, nextSpecMode(state.specMode), true));
    on(ui.open, () => { const q = document.querySelector('[data-testid="control-button-queue"]'); if (!q) throw new Error("vfd2din: native queue button [data-testid=control-button-queue] not found in DOM"); q.click(); });
    on(ui.angle, () => {
      state.angle = !state.angle;
      ui.face.classList.toggle("v2d-angle", state.angle);
    });
    on(ui.off, () => powerOff(ui));
    on(ui.source, () => {
      const d = P.data;
      const path = contextPath(d && d.context && d.context.uri);
      if (path) History.push(path);
      else flashMsg(ui, "NO SRC");
    });
    on(ui.mode, () => {
      state.mode = (state.mode + 1) % MODES.length;
      typeText(ui, modeText(state.mode, P.data && P.data.item));
    });
    on(ui.ti, () => {
      state.remaining = !state.remaining;
    });
    on(ui.sound, () => { if (!P.getMute()) { state.preMuteVol = P.getVolume(); P.toggleMute(); } else { P.toggleMute(); if (state.preMuteVol !== null) { P.setVolume(state.preMuteVol); state.preMuteVol = null; } } });
    on(ui.prev, () => P.back());
    on(ui.next, () => P.next());
    on(ui.play, () => P.togglePlay());

    let sd = null;
    const seekAt = (e) => seekFraction(e.clientX, sd.left, sd.width);
    ui.seek.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const dur = P.getDuration();
      if (!(dur > 0)) throw new Error(`vfd2din: cannot seek, durMs=${dur}`);
      const r = ui.seek.getBoundingClientRect();
      sd = { left: r.left, width: r.width, dur };
      ui.seek.setPointerCapture(e.pointerId);
      state.seekDrag = true;
      ui.seek.style.setProperty("--v2d-frac", seekAt(e).toFixed(4));
    });
    ui.seek.addEventListener("pointermove", (e) => {
      if (sd) ui.seek.style.setProperty("--v2d-frac", seekAt(e).toFixed(4));
    });
    ui.seek.addEventListener("pointerup", (e) => {
      if (!sd) return;
      P.seek(Math.round(seekAt(e) * sd.dur));
      state.seekHoldUntil = performance.now() + 800;
      sd = null;
      state.seekDrag = false;
      refresh(ui);
    });
    ui.seek.addEventListener("pointercancel", () => {
      sd = null;
      state.seekDrag = false;
    });
    ui.seek.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000 }[e.key];
      if (step === undefined && e.key !== "Home") return;
      e.preventDefault();
      const dur = P.getDuration();
      const target = e.key === "Home" ? 0 : seekStepMs(P.getProgress(), dur, step);
      P.seek(target);
      ui.seek.style.setProperty("--v2d-frac", (dur > 0 ? target / dur : 0).toFixed(4));
      state.seekHoldUntil = performance.now() + 800;
      refresh(ui);
    });

    let drag = null;
    ui.roller.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      drag = { y: e.clientY, v: currentVolume(), moved: false };
      ui.roller.setPointerCapture(e.pointerId);
    });
    ui.roller.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dy = drag.y - e.clientY;
      if (Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) setVolume(ui, drag.v + dy / 150);
    });
    ui.roller.addEventListener("pointerup", () => {
      if (drag && !drag.moved) P.togglePlay();
      drag = null;
      refresh(ui);
    });
    ui.roller.addEventListener("pointercancel", () => {
      drag = null;
    });
    ui.roller.addEventListener("wheel", (e) => {
      e.preventDefault();
      setVolume(ui, currentVolume() + (e.deltaY < 0 ? VOL_STEP : -VOL_STEP));
    }, { passive: false });
    ui.roller.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault();
        setVolume(ui, currentVolume() + VOL_STEP);
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault();
        setVolume(ui, currentVolume() - VOL_STEP);
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        P.togglePlay();
        refresh(ui);
      }
    });
  }

  // -- spectrum --
  function loadAnalysis(ui) {
    const item = Spicetify.Player.data && Spicetify.Player.data.item;
    delete root.dataset.v2dError;
    state.analysis = null;
    state.noData = false;
    ui.face.classList.remove("v2d-nodata");
    state.analysisUri = item ? item.uri : null;
    if (!item) return;
    const uri = item.uri;
    Spicetify.getAudioData(uri)
      .then((d) => {
        if (state.analysisUri !== uri) return;
        const ok = d && [d.segments, d.beats, d.bars].every((a) => Array.isArray(a) && a.length > 0);
        if (!ok) throw new Error(`getAudioData incomplete for ${uri}: keys=${JSON.stringify(d && Object.keys(d))}`);
        state.analysis = { segments: d.segments, beats: d.beats, bars: d.bars };
        kick(ui);
      })
      .catch((err) => {
        if (state.analysisUri !== uri) return;
        console.error(`vfd2din: getAudioData failed uri=${uri}`, err);
        state.noData = true;
        root.dataset.v2dError = String((err && err.message) || err);
        ui.face.classList.add("v2d-nodata");
        refresh(ui);
        kick(ui);
      });
  }

  function loadSpecMode() {
    const v = localStorage.getItem(SPEC_KEY);
    if (v === null) return "BARS";
    if (!SPEC_MODES.includes(v)) throw new Error(`vfd2din: invalid stored ${SPEC_KEY}=${v}`);
    return v;
  }

  function setSpecMode(ui, mode, save) {
    if (save) localStorage.setItem(SPEC_KEY, mode);
    state.specMode = mode;
    state.levels.fill(0);
    state.peaks.fill(0);
    ui.spec.classList.toggle("v2d-spec-off", mode === "OFF");
    setText(ui.modebox, mode);
    kick(ui);
  }

  function analysisAt() {
    const P = Spicetify.Player;
    const t = playbackTimes(P.getProgress(), P.getDuration());
    if (!state.analysis || !t.valid || !P.isPlaying() || state.off) return null;
    const s = t.progMs / 1000;
    const segs = state.analysis.segments;
    const seg = segs[Math.max(0, findIndexAt(segs, s))];
    return { seg, loud: loudMeter(seg.loudness_max), bb: barBeat(state.analysis.beats, state.analysis.bars, s) };
  }

  // Status panel: loudness bars and the clock colon (toggles on each beat while analysis plays).
  function applyStatus(ui, a) {
    const n = a ? levelBars(a.loud.segs) : 0;
    if (n !== state.lvlN) {
      state.lvlN = n;
      ui.lvl.forEach((b, i) => b.classList.toggle("v2d-on", i < n));
    }
    const beating = !!a && a.bb.beatIdx >= 0;
    ui.clock.classList.toggle("v2d-beat", beating);
    ui.clock.classList.toggle("v2d-cOff", beating && a.bb.beatIdx % 2 === 1);
  }

  function updateLevels(ui) {
    const a = analysisAt();
    applyStatus(ui, a);
    const run = !!a && state.specMode !== "OFF";
    const target = run ? arcLevels(a.seg, state.specMode === "ARC" ? RINGS : BAR_ROWS) : null;
    for (let i = 0; i < NOTES; i++) {
      state.levels[i] = decay(state.levels[i], target ? target[i] : 0, 0.8);
      state.peaks[i] = decay(state.peaks[i], state.levels[i], 0.94);
    }
    return run;
  }

  function ringColor(ui, r) {
    if (r < 3) return ui.colors.cyan;
    if (r < RINGS - 1) return ui.colors.blue;
    return ui.colors.yellow;
  }

  function barColor(ui, r) {
    if (r < 8) return ui.colors.cyan;
    return r < 10 ? ui.colors.amber : ui.colors.red;
  }

  function drawBars(ui, W, H, boot, cap) {
    const g = ui.ctx;
    const cols = NOTES * 2;
    const colW = W / (cols + (cols - 1) * 0.3);
    const gapW = colW * 0.3;
    const segH = (H - 4) / BAR_ROWS;
    for (let c = 0; c < cols; c++) {
      const i = c >> 1; // two sub-columns per note, same value
      const lvl = boot !== null ? boot : Math.min(cap, Math.round(state.levels[i]));
      const pk = boot !== null || state.off ? 0 : Math.round(state.peaks[i]);
      const x = c * (colW + gapW);
      for (let r = 0; r < BAR_ROWS; r++) {
        const lit = r < lvl;
        const isPeak = !lit && pk > lvl && r === pk - 1;
        g.fillStyle = lit ? barColor(ui, r) : isPeak ? ui.colors.peak : ui.colors.ghost;
        g.fillRect(x, H - 2 - (r + 1) * segH + 1, colW, Math.max(1, segH - 2));
      }
    }
  }

  function drawArc(ui, W, H, boot, cap) {
    const g = ui.ctx;
    const cx = W / 2;
    const cy = H - 2;
    const rOut = Math.min(H - 10, W / 2 - 10);
    const r0 = rOut * 0.34;
    const ringW = (rOut - r0) / RINGS;
    const sector = Math.PI / NOTES;
    const gap = 0.04;
    g.lineWidth = Math.max(1, ringW - 1.5);
    for (let i = 0; i < NOTES; i++) {
      const a0 = Math.PI + i * sector + gap / 2;
      const a1 = a0 + sector - gap;
      const lvl = boot !== null ? boot : Math.min(cap, Math.round(state.levels[i]));
      const pk = boot !== null || state.off ? 0 : Math.round(state.peaks[i]);
      for (let r = 0; r < RINGS; r++) {
        const lit = r < lvl;
        const isPeak = !lit && pk > lvl && r === pk - 1;
        g.strokeStyle = lit ? ringColor(ui, r) : isPeak ? ui.colors.peak : ui.colors.ghost;
        g.beginPath();
        g.arc(cx, cy, r0 + ringW * (r + 0.5), a0, a1);
        g.stroke();
      }
    }
    const P = Spicetify.Player;
    const t = playbackTimes(P.getProgress(), P.getDuration());
    const lit = boot !== null ? (boot > 0 ? PROGRESS_TICKS : 0) : t.valid && !state.off ? progressTicks(t.progMs, t.durMs) : 0;
    const tick = Math.PI / PROGRESS_TICKS;
    g.lineWidth = 3;
    for (let i = 0; i < PROGRESS_TICKS; i++) {
      g.strokeStyle = i < lit ? ui.colors.yellow : ui.colors.ghost;
      g.beginPath();
      g.arc(cx, cy, rOut + 5, Math.PI + i * tick + 0.01, Math.PI + (i + 1) * tick - 0.01);
      g.stroke();
    }
  }

  function draw(ui, now) {
    const g = ui.ctx;
    const dpr = ui.dpr;
    const W = ui.canvas.width / dpr;
    const H = ui.canvas.height / dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const arc = state.specMode === "ARC";
    const rows = arc ? RINGS : BAR_ROWS;
    const elapsed = Math.max(0, now - state.bootStart); // rAF timestamps can precede the performance.now() stamp
    const boot = state.bootStart >= 0 ? bootRings(elapsed, rows) : null;
    const cap = state.off ? offRings(Math.max(0, now - state.offStart), rows) : rows;
    if (arc) drawArc(ui, W, H, boot, cap);
    else drawBars(ui, W, H, boot, cap);
  }

  function anyMotion(now) {
    for (let i = 0; i < NOTES; i++) if (state.levels[i] > 0.05 || state.peaks[i] > 0.05) return true;
    if (state.bootStart >= 0 && now - state.bootStart < BOOT_MS) return true;
    return state.off && now - state.offStart < OFF_MS;
  }

  function frame(ui, now) {
    state.rafId = 0;
    if (document.hidden) return;
    if (now - state.lastDraw >= (reduced.matches ? 100 : 33)) {
      state.lastDraw = now;
      const run = updateLevels(ui);
      draw(ui, now);
      state.animating = run || anyMotion(now);
    }
    if (state.animating) state.rafId = requestAnimationFrame((n) => frame(ui, n));
  }

  function kick(ui) {
    state.animating = true;
    if (!state.rafId && !document.hidden) state.rafId = requestAnimationFrame((n) => frame(ui, n));
  }

  // -- power --
  const BOOT_STEPS = [
    [150, (f) => f.classList.remove("v2d-selftest")],
    [450, (f) => f.classList.add("v2d-b-src")],
    [550, (f) => f.classList.add("v2d-b-box1")],
    [630, (f) => f.classList.add("v2d-b-box2")],
    [710, (f) => f.classList.add("v2d-b-box3")],
    [790, (f) => f.classList.add("v2d-b-seat")],
    [900, (f) => f.classList.add("v2d-b-trk")],
    [1000, (f) => f.classList.add("v2d-b-time")],
    [1500, (f) => f.classList.add("v2d-b-arc")],
    [2000, (f) => f.classList.add("v2d-b-meters")], // 400 ms sweep ends at BOOT_MS
  ];
  const BOOT_CLASSES = ["v2d-booting", "v2d-selftest", "v2d-b-src", "v2d-b-box1", "v2d-b-box2", "v2d-b-box3",
    "v2d-b-seat", "v2d-b-trk", "v2d-b-time", "v2d-b-arc", "v2d-b-meters"];

  function boot(ui) {
    clearTextTimers();
    for (const id of state.timers.boot) clearTimeout(id);
    state.timers.boot = [];
    if (reduced.matches) {
      state.booting = false;
      state.bootStart = -1;
      refresh(ui);
      typeText(ui, modeText(state.mode, Spicetify.Player.data && Spicetify.Player.data.item));
      return;
    }
    const f = ui.face;
    state.booting = true;
    state.bootStart = performance.now();
    f.classList.remove(...BOOT_CLASSES);
    f.classList.add("v2d-booting", "v2d-selftest");
    setText(ui.mtxText, "");
    setText(ui.ti, "");
    for (const [at, fn] of BOOT_STEPS) state.timers.boot.push(setTimeout(() => fn(f), at));
    ["-", "-.-", "-.-- /", "-.-- / -.--"].forEach((s, i) => state.timers.boot.push(setTimeout(() => setText(ui.ti, s), 1000 + i * 80)));
    state.timers.boot.push(setTimeout(() => {
      f.classList.remove(...BOOT_CLASSES);
      state.booting = false;
      state.bootStart = -1;
      refresh(ui);
      typeText(ui, modeText(state.mode, Spicetify.Player.data && Spicetify.Player.data.item));
    }, BOOT_MS));
    kick(ui);
  }

  function powerOff(ui) {
    if (state.off) return;
    clearTextTimers();
    for (const id of state.timers.boot) clearTimeout(id);
    ui.face.classList.remove(...BOOT_CLASSES);
    state.booting = false;
    state.bootStart = -1;
    state.off = true;
    state.offStart = reduced.matches ? performance.now() - OFF_MS : performance.now();
    ui.face.classList.add("v2d-off");
    setText(ui.standby, standbyClock(new Date()));
    if (Spicetify.Player.isPlaying()) Spicetify.Player.pause();
    kick(ui);
  }

  function powerOn(ui) {
    if (!state.off) return;
    state.off = false;
    state.offStart = -1;
    ui.face.classList.remove("v2d-off");
    boot(ui);
  }

  // -- start --
  async function start() {
    await waitFor(() => Spicetify.Player && Spicetify.Platform && Spicetify.Platform.History && Spicetify.getAudioData,
      "Spicetify.Player/Platform.History/getAudioData");
    await waitFor(() => (Spicetify.Player.getProgress(), true), "Spicetify.Player.getProgress() to stop throwing");
    const bar = await waitFor(() => document.querySelector(".Root__now-playing-bar"), ".Root__now-playing-bar");
    state.specMode = loadSpecMode();
    const ui = buildFace();
    mount(ui, bar);
    setSpecMode(ui, state.specMode, false);
    bindControls(ui);
    state.uri = Spicetify.Player.data && Spicetify.Player.data.item ? Spicetify.Player.data.item.uri : null;
    loadAnalysis(ui);
    Spicetify.Player.addEventListener("songchange", () => refresh(ui));
    Spicetify.Player.addEventListener("onplaypause", () => {
      refresh(ui);
      if (state.off && Spicetify.Player.isPlaying()) powerOn(ui);
      kick(ui);
    });
    window.addEventListener("resize", () => {
      sizeCanvas(ui);
      kick(ui);
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) kick(ui);
    });
    setInterval(() => {
      if (!document.hidden) refresh(ui);
    }, 250);
    boot(ui);
  }

  start().catch((err) => {
    root.dataset.v2d = "error";
    root.dataset.v2dError = String((err && err.message) || err);
    console.error("vfd2din: start failed", err);
  });
})();
