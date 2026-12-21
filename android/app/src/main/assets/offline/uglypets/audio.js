/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
// UGLY PETS audio: the addon's synthesized battle sounds (sfx/*.ogg, made by tools/battlesfx.py) plus a small
// procedural chiptune loop for the menu and battles. Everything is local, so it works offline.
const SFX = ["acid","beam","bite","bonk","bubble","buff","crit","debuff","defeat","dodge","fire","ghost","heal","hearts","hit","hit_heavy",
  "immune","ko","magic","miss","mud","rattle","revive","roar","round","select","shield","slash","sleep","snow","splash","spores","start",
  "stun","swing","victory","vs","zap"];

export function createAudio(base) {
  let ctx = null, master = null, sfxBus = null, musBus = null, muted = false, musicOn = false, song = "menu", timer = 0, step = 0, nextT = 0;
  const buf = {};
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
    musBus = ctx.createGain(); musBus.gain.value = 0.16; musBus.connect(master);
    for (const n of SFX) fetch(`${base}sfx/${n}.ogg`).then(r => r.arrayBuffer()).then(a => ctx.decodeAudioData(a)).then(b => { buf[n] = b; }).catch(() => {});
    return ctx;
  }
  function play(n, vol = 1, rate = 1) {
    if (!ctx || muted || !buf[n]) return;
    const s = ctx.createBufferSource(); s.buffer = buf[n]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(sfxBus); s.start();
  }
  // ---- music: two little loops, scheduled a bar ahead
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  const SONGS = {
    menu: { bpm: 104, bass: [45, 45, 52, 52, 50, 50, 47, 47], lead: [69, 72, 76, 72, 74, 77, 81, 77, 71, 74, 79, 74, 72, 76, 79, 76] },
    play: { bpm: 132, bass: [40, 40, 43, 43, 45, 45, 38, 42], lead: [64, 67, 71, 67, 69, 72, 76, 72, 67, 71, 74, 71, 66, 69, 74, 78] },
  };
  function note(f, t, d, type, vol, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.02);
  }
  function tick() {
    if (!ctx || !musicOn) return;
    const S = SONGS[song] || SONGS.menu, spb = 60 / S.bpm / 2;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.6) {
      const i = step % 16;
      if (i % 2 === 0) note(N(S.bass[(step >> 1) % S.bass.length]), nextT, spb * 1.8, "triangle", 0.55, musBus);
      if (step % 32 < 28) note(N(S.lead[i]), nextT, spb * 0.9, "square", 0.16, musBus);
      if (i % 4 === 0) note(70, nextT, 0.09, "sine", 0.5, musBus);
      step++; nextT += spb;
    }
  }
  return {
    unlock() { const c = ensure(); if (c && c.state === "suspended") c.resume().catch(() => {}); },
    sfx: play,
    ui(n) { play(n === "ok" || n === "move" ? "select" : n === "back" ? "miss" : "select", n === "move" ? 0.35 : 0.6); },
    setMuted(m) { muted = !!m; if (master) master.gain.value = muted ? 0 : 0.9; },
    music(on) { musicOn = !!on; clearInterval(timer); if (musicOn && ensure()) { nextT = 0; timer = setInterval(tick, 150); tick(); } },
    song(name) { if (SONGS[name]) { song = name; step = 0; } },
    suspend() { try { ctx?.suspend(); } catch {} },
    resume() { try { ctx?.resume(); } catch {} },
    close() { clearInterval(timer); musicOn = false; try { ctx?.close(); } catch {} ctx = null; },
  };
}
