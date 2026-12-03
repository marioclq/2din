const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../Extensions/vfd2din.js");

test("formatClock renders m.ss like the head unit", () => {
  assert.equal(L.formatClock(0), "0.00");
  assert.equal(L.formatClock(13_400), "0.13");
  assert.equal(L.formatClock(222_999), "3.42");
  assert.equal(L.formatClock(3_600_000), "60.00");
});

test("formatClock rejects invalid durations and reports the input", () => {
  assert.throws(() => L.formatClock(-1), /ms=-1/);
  assert.throws(() => L.formatClock(NaN), /ms=NaN/);
});

test("playbackTimes accepts normal positions and clamps a small overshoot", () => {
  assert.deepEqual(L.playbackTimes(1000, 200000), { valid: true, progMs: 1000, durMs: 200000 });
  assert.deepEqual(L.playbackTimes(201000, 200000), { valid: true, progMs: 200000, durMs: 200000 });
});

test("playbackTimes flags epoch-sized, negative, NaN and zero-duration input", () => {
  assert.equal(L.playbackTimes(Date.now(), 200000).valid, false);
  assert.equal(L.playbackTimes(-5, 200000).valid, false);
  assert.equal(L.playbackTimes(NaN, 200000).valid, false);
  assert.equal(L.playbackTimes(0, 0).valid, false);
});

test("findIndexAt returns the last item started at or before t, -1 before the first", () => {
  const list = [{ start: 0.5 }, { start: 1 }, { start: 2 }];
  assert.equal(L.findIndexAt(list, 0.1), -1);
  assert.equal(L.findIndexAt(list, 0.5), 0);
  assert.equal(L.findIndexAt(list, 1.99), 1);
  assert.equal(L.findIndexAt(list, 99), 2);
});

test("findIndexAt rejects an empty list and a non-finite time", () => {
  assert.throws(() => L.findIndexAt([], 1), /empty list/);
  assert.throws(() => L.findIndexAt([{ start: 0 }], NaN), /t=NaN/);
});

test("arcLevels quantises pitch energy scaled by loudness into whole rings", () => {
  const pitches = [1, 0.5, 0, 0.25, 1, 1, 1, 1, 1, 1, 1, 0.1];
  assert.deepEqual(L.arcLevels({ pitches, loudness_max: 0 }, 7), [7, 4, 0, 2, 7, 7, 7, 7, 7, 7, 7, 1]);
  const quiet = L.arcLevels({ pitches, loudness_max: -30 }, 7);
  assert.equal(quiet[0], 4); // 1 * 0.5 * 7 = 3.5 -> 4
  assert.ok(L.arcLevels({ pitches, loudness_max: -80 }, 7).every((v) => v === 0));
});

test("arcLevels rejects segments without 12 finite pitches and reports the input", () => {
  assert.throws(() => L.arcLevels({ pitches: [1, 2], loudness_max: 0 }), /pitches/);
  assert.throws(() => L.arcLevels({ pitches: new Array(12).fill(NaN), loudness_max: 0 }), /pitch/);
  assert.throws(() => L.arcLevels({ pitches: new Array(12).fill(1), loudness_max: undefined }), /loudness/);
});

test("decay jumps up immediately and falls gradually", () => {
  assert.equal(L.decay(2, 5, 0.8), 5);
  assert.equal(L.decay(5, 0, 0.8), 4);
});

test("loudMeter maps -60..0 dB onto 10 segments and prints whole dB", () => {
  assert.deepEqual(L.loudMeter(0), { segs: 10, text: "0" });
  assert.deepEqual(L.loudMeter(-30.4), { segs: 5, text: "-30" });
  assert.deepEqual(L.loudMeter(-75), { segs: 0, text: "-75" });
});

test("barBeat counts the beat inside the current bar and the 1-based bar number", () => {
  const beats = [0.5, 1, 1.5, 2, 2.5, 3].map((start) => ({ start }));
  const bars = [{ start: 0.5 }, { start: 2.5 }];
  assert.deepEqual(L.barBeat(beats, bars, 0.2), { bar: 0, beat: 0, barIdx: -1, beatIdx: -1 });
  assert.deepEqual(L.barBeat(beats, bars, 1.7), { bar: 1, beat: 3, barIdx: 0, beatIdx: 2 });
  assert.deepEqual(L.barBeat(beats, bars, 2.6), { bar: 2, beat: 1, barIdx: 1, beatIdx: 4 });
});

test("barBeat honours the 0.05 s tolerance at a bar start and reports beat 0 before the first beat of a bar", () => {
  const bars = [{ start: 0.5 }, { start: 2.5 }];
  const near = [0.5, 1, 1.5, 2, 2.47, 3].map((start) => ({ start }));
  assert.deepEqual(L.barBeat(near, bars, 2.6), { bar: 2, beat: 1, barIdx: 1, beatIdx: 4 });
  const early = [0.5, 1, 1.5, 2, 2.4, 3].map((start) => ({ start }));
  assert.deepEqual(L.barBeat(early, bars, 2.6), { bar: 2, beat: 0, barIdx: 1, beatIdx: 4 });
});

test("sourceLabel names the playing context like the head unit source field", () => {
  assert.equal(L.sourceLabel("spotify:playlist:37i9dQZF1E8RT3ctYuORMA", false), "PL");
  assert.equal(L.sourceLabel("spotify:album:abc", false), "AL");
  assert.equal(L.sourceLabel("spotify:artist:abc", false), "AR");
  assert.equal(L.sourceLabel("spotify:user:me:collection", false), "LK");
  assert.equal(L.sourceLabel("spotify:show:abc", false), "PC");
  assert.equal(L.sourceLabel("spotify:playlist:abc", true), "LO");
  assert.equal(L.sourceLabel(undefined, false), "--");
  assert.equal(L.sourceLabel("spotify:station:abc", false), "--");
});

test("contextPath builds a navigable route or null", () => {
  assert.equal(L.contextPath("spotify:playlist:37i9dQZF1E8RT3ctYuORMA"), "/playlist/37i9dQZF1E8RT3ctYuORMA");
  assert.equal(L.contextPath("spotify:album:abc"), "/album/abc");
  assert.equal(L.contextPath("spotify:user:me:collection"), "/collection/tracks");
  assert.equal(L.contextPath("spotify:station:abc"), null);
  assert.equal(L.contextPath(null), null);
});

test("modeText rotates title, artists and album and shows visible placeholders", () => {
  const item = { name: "Song", artists: [{ name: "A" }, { name: "B" }], album: { name: "LP" } };
  assert.equal(L.modeText(0, item), "Song");
  assert.equal(L.modeText(1, item), "A, B");
  assert.equal(L.modeText(2, item), "LP");
  assert.equal(L.modeText(2, { name: "x", artists: [] }), "--");
  assert.equal(L.modeText(0, null), "NO DISC");
  assert.throws(() => L.modeText(5, item), /mode=5/);
});

test("trackNumber is 1-based and dashes when unknown", () => {
  assert.equal(L.trackNumber({ itemIndex: 10 }), "11");
  assert.equal(L.trackNumber({ itemIndex: -1 }), "--");
  assert.equal(L.trackNumber(null), "--");
});

test("volumeText shows Spotify's linear volume or MUTE, and rejects bad input", () => {
  assert.equal(L.volumeText(0.8000305, false), "VOL 80");
  assert.equal(L.volumeText(0.5, true), "MUTE");
  assert.throws(() => L.volumeText(NaN, false), /vol=NaN/);
});

test("progressTicks lights the outer ring proportionally and rejects invalid times", () => {
  assert.equal(L.progressTicks(0, 100000, 48), 0);
  assert.equal(L.progressTicks(50000, 100000, 48), 24);
  assert.equal(L.progressTicks(100000, 100000, 48), 48);
  assert.throws(() => L.progressTicks(Date.now(), 100000, 48), /progMs=/);
});

test("standbyClock pads hours and minutes", () => {
  assert.equal(L.standbyClock(new Date(2026, 0, 1, 7, 5)), "07:05");
});

test("bootRings: self-test, dark, then sweep from the centre outwards, null when done", () => {
  assert.equal(L.bootRings(0, 7), 7);
  assert.equal(L.bootRings(400, 7), 0);
  assert.equal(L.bootRings(1500, 7), 0);
  assert.equal(L.bootRings(1900, 7), 4);
  assert.equal(L.bootRings(2350, 7), 7);
  assert.equal(L.bootRings(2400, 7), null);
  assert.throws(() => L.bootRings(-1, 7), /elapsedMs=-1/);
  assert.throws(() => L.bootRings(NaN, 7), /elapsedMs=NaN/);
});

test("offRings collapses from the outside in over OFF_MS", () => {
  assert.equal(L.offRings(0, 7), 7);
  assert.equal(L.offRings(300, 7), 3);
  assert.equal(L.offRings(600, 7), 0);
  assert.equal(L.offRings(5000, 7), 0);
  assert.throws(() => L.offRings(-1, 7), /elapsedMs=-1/);
  assert.throws(() => L.offRings(NaN, 7), /elapsedMs=NaN/);
});

test("seekFraction maps a pointer x onto 0..1 of the bar and clamps outside it", () => {
  assert.equal(L.seekFraction(150, 100, 200), 0.25);
  assert.equal(L.seekFraction(50, 100, 200), 0);
  assert.equal(L.seekFraction(400, 100, 200), 1);
  assert.throws(() => L.seekFraction(150, 100, 0), /width=0/);
  assert.throws(() => L.seekFraction(NaN, 100, 200), /clientX=NaN/);
});

test("seekStepMs moves by a delta inside the track and rejects invalid progress", () => {
  assert.equal(L.seekStepMs(10000, 200000, 5000), 15000);
  assert.equal(L.seekStepMs(2000, 200000, -5000), 0);
  assert.equal(L.seekStepMs(198000, 200000, 5000), 200000);
  assert.throws(() => L.seekStepMs(Date.now(), 200000, 5000), /progMs=/);
});

test("nextSpecMode cycles BARS -> ARC -> OFF -> BARS and rejects unknown modes", () => {
  assert.equal(L.nextSpecMode("BARS"), "ARC");
  assert.equal(L.nextSpecMode("ARC"), "OFF");
  assert.equal(L.nextSpecMode("OFF"), "BARS");
  assert.throws(() => L.nextSpecMode("FLAT"), /mode=FLAT/);
});

test("levelBars maps the 0..10 loudness segments onto 5 level bars", () => {
  assert.equal(L.levelBars(0), 0);
  assert.equal(L.levelBars(5), 3);
  assert.equal(L.levelBars(10), 5);
  assert.throws(() => L.levelBars(11), /segs10=11/);
});

test("timePair shows elapsed or remaining over the total, and a visible placeholder when invalid", () => {
  assert.equal(L.timePair(1000, 225000, false), "0.01 / 3.45");
  assert.equal(L.timePair(1000, 225000, true), "-3.44 / 3.45");
  assert.equal(L.timePair(Date.now(), 225000, false), "-.-- / -.--");
});
