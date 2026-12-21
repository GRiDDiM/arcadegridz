/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
// UGLY PETS — the pet battle minigame from BDC's Ugly Pets Pack (UglyUI, World of Warcraft), ported for phones.
// Pick a team of 3 from 20 WoW-style pets, swap them mid-battle like retail pet battles, beat the computer or the
// three bosses (Milktea, Mecha-Uggo, King Gloop). GAUNTLET = scored run of fights back to back; PRACTICE = one fight.
// Same rules engine as the addon (engine.js is a straight port), works fully offline (no network calls in play).
import { createShell, FONT_UI, FONT_DISPLAY } from "/arcade-shell.js?v=1204-sc1";
import { createAudio } from "./audio.js?v=1216-up1";
import * as E from "./engine.js?v=1216-up1";
const D = E.DATA;
const GAME_ID = "ugly-pets", KEY = "uglypets", W = 1280, H = 720, TAU = Math.PI * 2, GROUND = 474;
const BASE = new URL(".", import.meta.url).href;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - t, 3), fmt = n => Math.round(n).toLocaleString("en-US");
const FAM_ICON = { Humanoid: "♟", Dragonkin: "♦", Flying: "➶", Undead: "☠", Critter: "✿", Magic: "✦", Elemental: "♨", Beast: "♞", Aquatic: "≈", Mechanical: "⚙" };
const AURA_WORD = { dmgUp: "POWER UP!", dmgDown: "WEAKENED", accDown: "BLINDED", vuln: "EXPOSED", shield: "SHIELDED", dodge: "EVASIVE", dot: "HURTING", hot: "HEALING", stun: "STUNNED" };
const famCol = f => D.COLORS[f] || "#ccc";
const rgb = c => Array.isArray(c) ? `rgb(${c.map(v => Math.round(v * 255)).join(",")})` : c;

// ---------------- art ----------------
const IMG = {};
const FX = ["beam","bone","bubble","burst","cloud","flame","ghost","glow","heart","orb","plus","pow","ring","shield","slash","snowball","sparkle","splat","stars","zzz"];
function loadImg(key, src) { return new Promise(r => { const i = new Image(); i.onload = () => { IMG[key] = i; r(); }; i.onerror = r; i.src = src; }); }
function loadArt() {
  const L = [loadImg("logo", BASE + "art/logo.webp")];
  for (const k of Object.keys(D.PETS)) { L.push(loadImg("pet_" + k, BASE + `art/pet_${k}.webp`)); L.push(loadImg("arena_" + k, BASE + `art/arena_${k}.webp`)); }
  for (const f of FX) L.push(loadImg("fx_" + f, BASE + `fx/${f}.png`));
  return Promise.all(L);
}
const tintCache = new Map();
function tinted(name, col) {
  const key = name + "|" + col, hit = tintCache.get(key);
  if (hit) return hit;
  const im = IMG["fx_" + name]; if (!im) return null;
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
  const x = c.getContext("2d"); x.drawImage(im, 0, 0);
  if (col && col !== "#fff") { x.globalCompositeOperation = "multiply"; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = "destination-in"; x.drawImage(im, 0, 0); }
  tintCache.set(key, c); return c;
}
const petSize = k => { const d = D.PETS[k]; return Math.min(d.boss ? 430 : 330, 238 * (d.height || 1) * (d.cellScale || 1.2)); };

// ---------------- mount ----------------
export function mountUglyPets(root, { onExit, preview = false } = {}) {
  const audio = createAudio(BASE);
  let loaded = false; loadArt().then(() => { loaded = true; });
  const snd = (n, v, r) => audio.sfx(n, v, r);
  let mode = "gauntlet";                    // gauntlet | practice
  let scene = "attract";                    // pick | battle | result | attract
  let time = 0, shake = 0, flash = 0;
  let B = null;                             // current battle view
  let pick = null;                          // team picker state
  let res = null;                           // result screen state
  let run = null;                           // gauntlet run
  let buttons = [], focus = 0, hover = -1, spd = 1;
  const timers = [];
  const wait = s => new Promise(r => timers.push({ t: s, r }));
  const tween = (dur, fn) => new Promise(r => { const tw = { t: 0, dur, fn, r }; timers.push(tw); fn(0); });

  const shell = createShell(root, {
    id: GAME_ID, key: KEY, W, H, title: "UGLY PETS", logo: ["UGLY", "PETS"], tag: "3V3 PET BATTLES", colors: { a: "#7cff5a", b: "#ff6fb5" }, audio,
    pre: ["ARCADEGRIDZ", "PRESENTS"],
    kbActions: [{ id: "up", label: "MOVE UP", def: "ArrowUp" }, { id: "down", label: "MOVE DOWN", def: "ArrowDown" }, { id: "left", label: "MOVE LEFT", def: "ArrowLeft" },
      { id: "right", label: "MOVE RIGHT", def: "ArrowRight" }, { id: "ok", label: "PICK / CONFIRM", def: "KeyZ" }, { id: "back", label: "BACK / INFO", def: "KeyX" }],
    padActions: [{ id: "ok", label: "PICK / CONFIRM", def: "Escape" }, { id: "back", label: "BACK / INFO", def: "Space" }],
    kbFallback: { Enter: "ok", NumpadEnter: "ok", Space: "ok", KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right", Backspace: "back" },
    touch: [],
    howTo: dev => [
      ["TEAM", "Pick 3 pets. The first one leads. Every pet has a family that is strong against one family and weak against another."],
      ["FIGHT", dev === "touch" ? "Tap an ability. Bright = strong against the foe, dim = weak." : "Move to an ability and confirm. STRONG / WEAK shows the matchup."],
      ["SWAP", "Tap one of your pets under the buttons to swap it in. Swapping uses your turn. After a K.O. you pick who goes in next for free."],
      ["GAUNTLET", "Fight one computer team after another. They get tougher, every 5th fight is a boss. Your team heals between fights. Lose once and the run is over."],
      ["PRACTICE", "One fight against a random team or a boss. Wins and losses are kept."],
      ["FAMILIES", "Humanoids heal when they hit, Mechanicals come back once, Undead fight one more round, Critters can't be stunned, Magic can't take more than 35% from a hit, Flying dodge more, Elementals ignore lingering damage, Beasts hit harder when hurt, Aquatic halve lingering damage, Dragonkin hit harder after breaking a foe."]],
    bestText: () => `BEST GAUNTLET: ${fmt(shell.store.get("best", 0))}`,
    modes: [{ id: "gauntlet", label: "GAUNTLET", hint: "SCORED RUN // FIGHTS GET TOUGHER // BOSS EVERY 5TH", best: () => fmt(shell.store.get("best", 0)) },
      { id: "practice", label: "PRACTICE", hint: "ONE FIGHT VS A RANDOM TEAM OR A BOSS", best: () => { const r = rec(); return `${r.w}-${r.l}`; } }],
    modeTitle: "PICK A MODE", mode: () => mode, setMode: m => { mode = m; },
    song: () => "play",
    statusLine: () => mode === "gauntlet" && run ? `GAUNTLET // FIGHT ${run.fight} // ${fmt(run.score)}` : "UGLY PETS",
    update, draw, newRun, attract, action,
    onExit, publish: () => {},
  });
  const { canvas, ctx } = shell;
  const rec = () => shell.store.get("rec", { w: 0, l: 0 });
  spd = shell.store.get("speed", 1) === 2 ? 2 : 1;

  // ---------------- runs / screens ----------------
  function newRun() {
    timers.length = 0; B = null; res = null; shake = flash = 0;
    run = mode === "gauntlet" ? { fight: 0, score: 0, wins: 0, bosses: 0, dealt: 0 } : null;
    openPicker();
  }
  function attract() {
    timers.length = 0; res = null; run = null; scene = "attract";
    const keys = [...D.ORDER].sort(() => Math.random() - .5);
    startBattle(keys.slice(0, 3), keys.slice(3, 6), { demo: true });
  }
  function myTeamSaved() { const t = E.team(shell.store.get("team", "")); return t.length === 3 ? t : ["gizmo", "ember", "uggo"]; }
  function openPicker() {
    scene = "pick"; B = null; focus = 0;
    pick = { team: myTeamSaved().slice(), sel: myTeamSaved()[0], foe: "random" };
  }
  function autoPickTeam() {
    const keys = [...D.ORDER].sort(() => Math.random() - .5);
    pick.team = keys.slice(0, 3);
    timers.push({ t: 1.2, r: () => { if (scene === "pick") goFight(); } });
  }
  function goFight(foe) {
    if (pick.team.length !== 3) { shell.banner("PICK 3 PETS", "TAP A PET TO ADD IT"); snd("miss"); return; }
    shell.store.set("team", pick.team.join(","));
    if (mode === "gauntlet") { nextGauntletFight(); return; }
    foe = foe || pick.foe;
    const foeTeam = foe === "random" ? randomFoeTeam(pick.team) : [foe];
    startBattle(pick.team.slice(), foeTeam, { boss: D.PETS[foeTeam[0]].boss ? foeTeam[0] : null });
  }
  function randomFoeTeam(mine) { return [...D.ORDER].filter(k => !mine.includes(k) || Math.random() < .3).sort(() => Math.random() - .5).slice(0, 3); }
  function nextGauntletFight() {
    run.fight++;
    const n = run.fight, bossI = n % 5 === 0 ? ((n / 5 - 1) % 3) : -1, loop = Math.floor((n - 1) / 15);
    const grow = 1 + (n - 1) * 0.045 + loop * 0.15;
    const foeTeam = bossI >= 0 ? [D.BOSSES[bossI]] : randomFoeTeam(pick.team);
    startBattle(pick.team.slice(), foeTeam, { boss: bossI >= 0 ? foeTeam[0] : null, scale: { 2: { hp: bossI >= 0 ? 1 + loop * 0.25 : grow, power: bossI >= 0 ? 1 + loop * 0.12 : 1 + (n - 1) * 0.02 + loop * 0.08 } } });
  }

  // ---------------- battle view ----------------
  function startBattle(teamA, teamB, opt = {}) {
    const seed = 1 + Math.floor(Math.random() * 2147483000);
    const st = E.create(teamA, teamB, seed, { scale: opt.scale });
    B = { st, demo: !!opt.demo, boss: opt.boss || null, rngA: E.newRng(seed + 11), rngB: E.newRng(seed + 23), busy: true, log: [], logT: 0,
      cur: { 1: 1, 2: 1 }, spr: {}, pops: [], fx: [], projs: [], beams: [], repl: 0, stats: { 1: blankStats(), 2: blankStats() }, introT: 0, banner: null };
    for (const s of [1, 2]) for (const p of st.teams[s]) p.hpShow = p.hp;
    for (const s of [1, 2]) setSprite(s, st.pets[s].key);
    if (!B.demo) { scene = "battle"; audio.song("play"); }
    intro();
  }
  const blankStats = () => ({ dealt: 0, taken: 0, healed: 0, crits: 0, dodges: 0, misses: 0, biggest: 0, kos: 0 });
  function setSprite(side, key) {
    const size = petSize(key), d = D.PETS[key];
    B.spr[side] = { key, size, x: 0, y: 0, rot: 0, frame: null, alpha: 1, flash: 0, scale: 1, down: false, home: side === 1 ? 330 : 950, feet: d.feet || 0.1, glow: null };
  }
  const homeX = s => B.spr[s].home;
  const center = s => { const p = B.spr[s]; return [p.home + p.x, GROUND - p.size * (0.42 - p.feet) + p.y]; };
  async function intro() {
    B.busy = true; snd("vs");
    for (const s of [1, 2]) B.spr[s].x = s === 1 ? -520 : 520;
    await tween(0.7, k => { for (const s of [1, 2]) { B.spr[s].x = (s === 1 ? -520 : 520) * (1 - ease(k)); B.spr[s].frame = k < 1 ? Math.floor(time * 16) % 8 : null; } });
    for (const s of [1, 2]) B.spr[s].frame = null;
    bannerText(B.boss ? `${D.PETS[B.boss].name.toUpperCase()}!` : "FIGHT!", B.boss ? "BOSS BATTLE" : `ROUND 1`);
    snd("start");
    await wait(0.9);
    B.busy = false;
    turnStart();
  }
  function bannerText(a, b = "") { if (B) B.banner = { a, b, t: 0 }; }
  function say(t) { if (!B) return; B.log.push(t); if (B.log.length > 3) B.log.shift(); B.logT = 0; }
  function turnStart() {
    if (!B || B.st.over) return;
    B.repl = 0;
    if (B.demo) { timers.push({ t: B.demo ? 0.35 : 0.5, r: () => { if (B && !B.busy && !B.st.over) submit(E.aiPick(B.st, 1, B.rngA)); } }); return; }
    if (B.st.needSwap[1]) { say("Pick your next pet!"); snd("round", 0.5); }
    focus = 0;
  }
  function submit(pickA) {
    if (!B || B.busy || B.st.over) return;
    const st = B.st, pickB = E.aiPick(st, 2, B.rngB);
    B.busy = true;
    const ev = E.resolve(st, pickA, pickB);
    play(ev).then(() => {
      if (!B) return;
      B.busy = false;
      if (st.over) finish(); else turnStart();
    });
  }
  function playerPet() { return B.repl ? B.st.teams[1][B.repl - 1] : B.st.pets[1]; }
  function choose(idx) {
    if (!B || B.busy || B.st.over || B.demo) return;
    if (B.st.needSwap[1] && !B.repl) { shell.banner("PICK YOUR NEXT PET", "TAP ONE OF YOUR PETS"); snd("miss"); return; }
    const p = playerPet();
    if (!E.usable(B.st, 1, idx, p)) { snd("miss"); return; }
    snd("select", 0.5);
    submit(B.repl * 10 + idx);
  }
  function swapTo(slot) {
    if (!B || B.busy || B.st.over || B.demo) return;
    const st = B.st, p = st.teams[1][slot - 1];
    if (!p || !p.alive) { snd("miss"); return; }
    if (st.needSwap[1]) { if (slot === st.active[1]) return; B.repl = slot; snd("select", 0.6); say(`${D.PETS[p.key].name} is ready. Pick a move!`); return; }
    if (slot === st.active[1]) return;
    snd("select", 0.5);
    submit(3 + slot);
  }
  function passTurn() {
    if (!B || B.busy || B.st.over || B.demo) return;
    if (B.st.needSwap[1] && !B.repl) { shell.banner("PICK YOUR NEXT PET", "TAP ONE OF YOUR PETS"); return; }
    submit(B.repl * 10);
  }

  // ---------------- event playback ----------------
  const IMPACT = new Set(["hit", "miss", "dodge", "heal", "aura", "die", "revive", "undead", "immune", "resist"]);
  function petOn(side) { return B.st.teams[side][B.cur[side] - 1]; }
  async function play(ev) {
    let i = 0;
    while (i < ev.length && B) {
      const e = ev[i++];
      if (e.t === "round") { B.roundShow = e.round; if (e.round > 1) bannerText(`ROUND ${e.round}`); await wait(0.25); continue; }
      if (e.t === "swap") { await doSwapAnim(e); continue; }
      if (e.t === "use") {
        const group = [];
        while (i < ev.length && IMPACT.has(ev[i].t)) group.push(ev[i++]);
        await doUse(e, group); await wait(0.25); continue;
      }
      await doImpact(e);
      if (e.t === "over") break;
    }
  }
  function lookFor(name, typ) { return D.LOOK[name] || { move: "proj", fx: "orb", hit: "burst", col: hexRgb(famCol(typ)), snd: "zap", hsnd: "hit" }; }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  async function doSwapAnim(e) {
    const s = e.side, sp = B.spr[s], dir = s === 1 ? -1 : 1;
    snd("dodge", 0.6);
    if (!sp.down) await tween(0.3, k => { sp.x = dir * 600 * ease(k); sp.frame = Math.floor(time * 16) % 8; });
    B.cur[s] = e.to;
    setSprite(s, e.key);
    const np = B.spr[s]; np.x = dir * 600;
    say(`${s === 1 ? "Go" : "The foe sends in"}, ${D.PETS[e.key].name}!`);
    await tween(0.35, k => { np.x = dir * 600 * (1 - ease(k)); np.frame = k < 1 ? Math.floor(time * 16) % 8 : null; });
    np.frame = null; np.x = 0;
    pop(s, s === 1 ? `GO, ${D.PETS[e.key].name.toUpperCase()}!` : D.PETS[e.key].name.toUpperCase(), "#fff", 34);
    await wait(0.2);
  }
  async function doUse(e, group) {
    const s = e.side, foe = 3 - s, look = lookFor(e.name, e.typ), sp = B.spr[s], dir = s === 1 ? 1 : -1;
    const col = rgb(look.col || [1, 1, 1]);
    say(`${D.PETS[petOn(s).key].name} used ${e.name}!`);
    pop(s, e.name.toUpperCase(), "#ffe680", 26, -150);
    const m = look.move;
    const hits = () => group.filter(g => g.side === foe && (g.t === "hit" || g.t === "miss" || g.t === "dodge" || g.t === "immune"));
    const rest = () => group.filter(g => !(g.side === foe && (g.t === "hit" || g.t === "miss" || g.t === "dodge" || g.t === "immune")));
    if (m === "self") {
      snd(look.snd || "buff");
      await tween(0.25, k => { sp.y = -26 * Math.sin(k * Math.PI); });
      const [cx, cy] = center(s);
      if (look.ring || look.rings) for (let r = 0; r < (look.rings || 1); r++) burst("ring", cx, cy, col, { size: 120 + r * 40, grow: 3, life: 0.6 + r * 0.15, add: true });
      for (let j = 0; j < 8; j++) burst(look.fx || "sparkle", cx + (Math.random() - .5) * 160, cy + (Math.random() - .3) * 120, col, { size: 46, vy: -90, life: 0.9, add: true });
      if (look.shake) shake = Math.max(shake, 12);
      await wait(0.45);
      for (const g of group) await doImpact(g);
      return;
    }
    if (m === "melee" || m === "leap" || m === "slide" || m === "multi") {
      const dx = (homeX(foe) - homeX(s)) - dir * (B.spr[foe].size * 0.42 + sp.size * 0.3);
      snd(look.snd || "swing", 0.8);
      await tween(m === "leap" ? 0.45 : 0.32, k => { const q = ease(k); sp.x = dx * q; sp.y = m === "leap" ? -150 * Math.sin(k * Math.PI) : 0; sp.rot = m === "slide" ? dir * 0.5 * q : 0; sp.frame = Math.floor(time * 18) % 8; });
      const hs = hits();
      for (let j = 0; j < Math.max(1, hs.length); j++) {
        await tween(0.12, k => { sp.x = dx + dir * 26 * Math.sin(k * Math.PI); });
        if (hs[j]) await doImpact(hs[j], look);
        if (look.shake && j === 0) shake = Math.max(shake, 14);
        await wait(hs.length > 1 ? (look.fast ? 0.08 : 0.16) : 0.1);
      }
      for (const g of rest()) await doImpact(g, look);
      await tween(0.3, k => { const q = ease(k); sp.x = dx * (1 - q); sp.y = 0; sp.rot = 0; sp.frame = k < 1 ? Math.floor(time * 18) % 8 : null; });
      sp.frame = null; sp.x = 0; sp.rot = 0;
      return;
    }
    if (m === "beam") {
      snd(look.snd || "beam");
      await tween(0.2, k => { sp.x = -dir * 12 * k; });
      const [ax, ay] = center(s), [bx, by] = center(foe);
      const bm = { ax: ax + dir * sp.size * 0.25, ay: ay - 10, bx, by, col, t: 0, life: look.short ? 0.3 : 0.5 };
      B.beams.push(bm);
      await wait(0.18);
      for (const g of hits()) { await doImpact(g, look); await wait(0.08); }
      for (const g of rest()) await doImpact(g, look);
      await tween(0.2, k => { sp.x = -dir * 12 * (1 - k); });
      return;
    }
    // projectile
    const hs = hits();
    await tween(0.3, k => { sp.x = -dir * 14 * Math.sin(k * Math.PI); });
    for (let j = 0; j < Math.max(1, hs.length); j++) {
      snd(look.snd || "zap", 0.8);
      const [ax, ay] = center(s), [bx, by] = center(foe);
      const pj = { img: look.fx || "orb", col, ax: ax + dir * sp.size * 0.25, ay: ay - 20, bx, by, t: 0, dur: look.slow ? 0.6 : 0.4, arc: look.arc || 0, spin: look.spin, wobble: look.wobble, add: !look.blend || look.blend === "ADD", big: look.big };
      B.projs.push(pj);
      await wait(pj.dur);
      B.projs.splice(B.projs.indexOf(pj), 1);
      if (hs[j]) await doImpact(hs[j], look);
      if (hs.length > 1) await wait(0.06);
    }
    for (const g of rest()) await doImpact(g, look);
  }
  async function doImpact(e, look) {
    const s = e.side;
    const st = B.stats;
    switch (e.t) {
      case "hit": case "dot": {
        const p = petOn(s); p.hpShow = e.hp;
        const [cx, cy] = center(s), col = look ? rgb(look.col || [1, 1, 1]) : "#fff";
        if (e.t === "hit") {
          burst(look?.hit || "burst", cx + (Math.random() - .5) * 40, cy + (Math.random() - .5) * 40, col, { size: look?.big ? 190 : 140, grow: 1.2, life: 0.35, add: !look || !look.blend || look.blend === "ADD" });
          B.spr[s].flash = 1;
          tween(0.18, k => { B.spr[s].x = (s === 1 ? -1 : 1) * 18 * Math.sin(k * Math.PI); });
          snd(e.crit ? "crit" : (look?.hsnd || "hit"), 0.9);
          if (e.crit) { shake = Math.max(shake, 16); flash = 0.35; }
          else if (e.mult > 1) shake = Math.max(shake, 8);
        } else snd("debuff", 0.5);
        const c = e.crit ? "#ffd23a" : e.mult > 1 ? "#ff8a3a" : e.mult < 1 ? "#a9b4c8" : "#fff";
        pop(s, `-${fmt(e.amt)}`, c, e.crit ? 58 : 44);
        if (e.crit) pop(s, "CRITICAL!", "#ffd23a", 30, -60);
        else if (e.t === "hit" && e.mult > 1) pop(s, "STRONG!", "#ff8a3a", 26, -60);
        else if (e.t === "hit" && e.mult < 1) pop(s, "weak...", "#a9b4c8", 24, -60);
        if (e.aura) pop(s, e.aura, "#c8a0ff", 20, -96);
        st[3 - s].dealt += e.amt; st[s].taken += e.amt; if (e.crit) st[3 - s].crits++; st[3 - s].biggest = Math.max(st[3 - s].biggest, e.amt);
        if (run && s === 2) run.dealt += e.amt;
        await wait(e.t === "dot" ? 0.4 : 0.22); break;
      }
      case "miss": pop(s, "MISS", "#ccd", 36); snd("miss"); st[3 - s].misses++; await wait(0.25); break;
      case "dodge": { pop(s, "DODGE!", "#7adfff", 38); snd("dodge"); st[s].dodges++; const sp = B.spr[s]; await tween(0.3, k => { sp.y = -60 * Math.sin(k * Math.PI); sp.x = (s === 1 ? -1 : 1) * 40 * Math.sin(k * Math.PI); }); break; }
      case "heal": { const p = petOn(s); p.hpShow = e.hp; pop(s, `+${fmt(e.amt)}`, "#6aff8a", 40, e.why === "passive" ? -40 : 0); const [cx, cy] = center(s); burst("plus", cx, cy - 20, "#6aff8a", { size: 60, vy: -70, life: 0.7, add: true }); st[s].healed += e.amt; if (e.why !== "passive") snd("heal", 0.5); await wait(0.25); break; }
      case "aura": { const w = AURA_WORD[e.kind] || e.kind.toUpperCase(); pop(s, w, e.kind === "stun" ? "#ffd23a" : "#d8b0ff", 28, -100); if (e.kind === "stun") snd("stun"); else if (["dmgDown", "accDown", "vuln"].includes(e.kind)) snd("debuff", 0.6); await wait(0.25); break; }
      case "resist": pop(s, "RESIST", "#fff", 30, -100); snd("immune", 0.6); await wait(0.25); break;
      case "immune": pop(s, "IMMUNE", "#c8a0ff", 34); snd("immune"); await wait(0.25); break;
      case "revive": { const p = petOn(s); p.hpShow = e.hp; pop(s, "REBOOTED!", "#9af4ff", 40); snd("revive"); const [cx, cy] = center(s); burst("sparkle", cx, cy, "#9af4ff", { size: 200, grow: 1.5, life: 0.7, add: true }); await wait(0.5); break; }
      case "undead": { const p = petOn(s); p.hpShow = 0; pop(s, "NOT DEAD YET!", "#c8a0ff", 36); snd("ghost"); B.spr[s].glow = "#a58ad0"; await wait(0.5); break; }
      case "die": { const sp = B.spr[s]; st[3 - s].kos++; snd("ko"); bannerText("K.O.!"); pop(s, "K.O.!", "#ff5a6a", 56); sp.glow = null;
        await tween(0.6, k => { sp.rot = (s === 1 ? -1 : 1) * 1.4 * ease(k); sp.alpha = 1 - k * 0.75; sp.y = 30 * k; }); sp.down = true; await wait(0.3); break; }
      case "stunned": pop(s, e.sleep ? "ZZZ... ASLEEP" : "STUNNED", "#ffd23a", 34); snd(e.sleep ? "sleep" : "stun"); { const [cx, cy] = center(s); burst(e.sleep ? "zzz" : "stars", cx, cy - B.spr[s].size * 0.35, "#fff", { size: 90, vy: -40, life: 0.9 }); } say(`${D.PETS[petOn(s).key].name} can't move!`); await wait(0.6); break;
      case "pass": pop(s, "PASS", "#aab", 30); say(`${D.PETS[petOn(s).key].name} waits.`); await wait(0.4); break;
      case "over": await wait(0.4); break;
    }
  }
  function pop(side, text, col, size, dy = 0) {
    const [cx, cy] = center(side);
    B.pops.push({ text, col, size, x: clamp(cx + (Math.random() - .5) * 30, 160, W - 160), y: Math.max(200, cy - B.spr[side].size * 0.35 + dy), t: 0, life: 1.1 });
  }
  function burst(img, x, y, col, o = {}) {
    B.fx.push({ img, x, y, col, size: o.size || 80, grow: o.grow || 0, vy: o.vy || 0, life: o.life || 0.5, t: 0, add: o.add !== false, rot: Math.random() * TAU });
  }

  // ---------------- results ----------------
  function finish() {
    const st = B.st, won = st.winner === 1, demo = B.demo;
    if (demo) { timers.push({ t: 2.5, r: () => { if (scene === "attract") attract(); } }); return; }
    snd(won ? "victory" : "defeat");
    const hpLeft = st.teams[1].reduce((a, p) => a + Math.max(0, p.hp), 0), hpMax = st.teams[1].reduce((a, p) => a + p.maxhp, 0);
    let gained = 0;
    if (mode === "practice") {
      const r = rec(); if (won) r.w++; else r.l++; shell.store.set("rec", r);
      if (B.boss) { const br = shell.store.get("boss", {}); const b = br[B.boss] || { w: 0, l: 0 }; if (won) b.w++; else b.l++; br[B.boss] = b; shell.store.set("boss", br); }
    } else if (won) {
      gained = 500 + 150 * run.fight + Math.round(1000 * hpLeft / hpMax) + (B.boss ? 2500 : 0) + Math.max(0, 300 - 15 * st.round);
      run.score += gained; run.wins++; if (B.boss) run.bosses++;
    }
    res = { won, gained, rounds: st.round - (st.over ? 1 : 0), hpPct: Math.round(100 * hpLeft / hpMax), stats: B.stats, boss: B.boss, t: 0, timeout: false };
    scene = "result"; focus = 0;
    if (!won && mode === "gauntlet") timers.push({ t: 2.2, r: endRun });
  }
  function resultNext() {
    if (!res) return;
    if (mode === "gauntlet") { if (res.won) { res = null; nextGauntletFight(); } return; }
    res = null;
    goFight();
  }
  function endRun() {
    if (!run || shell.scene !== "play") return;
    const best = shell.store.get("best", 0), isBest = run.score > best;
    if (isBest && !shell.assisted) shell.store.set("best", run.score);
    if (!preview && !shell.assisted && run.score > 0) window.dispatchEvent(new CustomEvent("arcadegridz:score", { detail: { gameId: GAME_ID, score: Math.round(run.score), mode: "solo" } }));
    shell.gameOver({ title: ["RUN", "OVER"], isBest, lines: [["SCORE", fmt(run.score)], ["FIGHTS WON", String(run.wins)], ["BOSSES BEATEN", String(run.bosses)], ["DAMAGE DEALT", fmt(run.dealt)], ["TEAM", pick.team.map(k => D.PETS[k].name).join(", ").toUpperCase()]] });
  }

  // ---------------- input ----------------
  function action(id, down) {
    if (!down || id === "*release") return;
    if (id.startsWith("dir:")) id = id.slice(4);
    if (["up", "down", "left", "right"].includes(id)) { moveFocus(id); return; }
    if (id === "ok") { const b = buttons[focus]; if (b && !b.off) press(b); return; }
    if (id === "back") { if (scene === "pick") { const b = buttons.find(x => x.id === "fight"); if (b) { focus = buttons.indexOf(b); } } return; }
  }
  function moveFocus(dir) {
    if (!buttons.length) return;
    const a = buttons[focus] || buttons[0], ax = a.x + a.w / 2, ay = a.y + a.h / 2;
    let best = -1, bs = 1e9;
    buttons.forEach((b, i) => {
      if (i === focus) return;
      const bx = b.x + b.w / 2, by = b.y + b.h / 2, dx = bx - ax, dy = by - ay;
      const ok = dir === "left" ? dx < -4 : dir === "right" ? dx > 4 : dir === "up" ? dy < -4 : dy > 4;
      if (!ok) return;
      const main = dir === "left" || dir === "right" ? Math.abs(dx) : Math.abs(dy), side = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
      const sc = main + side * 2.2;
      if (sc < bs) { bs = sc; best = i; }
    });
    if (best >= 0) { focus = best; audio.ui("move"); }
  }
  function press(b) { audio.unlock(); b.act(); }
  function toCanvas(e) { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; }
  const hitAt = (x, y) => buttons.findIndex(b => !b.hidden && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  const onDown = e => {
    if (!shell.canPlay()) return;
    const [x, y] = toCanvas(e), i = hitAt(x, y);
    if (i >= 0) { focus = i; if (!buttons[i].off) press(buttons[i]); else snd("miss", 0.5); e.preventDefault(); }
  };
  const onMove = e => { if (e.pointerType !== "mouse") return; const [x, y] = toCanvas(e); hover = hitAt(x, y); canvas.style.cursor = hover >= 0 ? "pointer" : ""; };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);

  // ---------------- update ----------------
  function update(dt, m) {
    time += dt;
    if (!loaded) return;
    if (m === "auto" && scene === "battle" && B && !B.busy && !B.st.over && !B.waitAuto) { B.waitAuto = true; timers.push({ t: 0.4, r: () => { if (B) { B.waitAuto = false; if (!B.busy && !B.st.over) submit(E.aiPick(B.st, 1, B.rngA)); } } }); }
    if (m === "auto" && scene === "pick" && !pick.autoQueued) { pick.autoQueued = true; autoPickTeam(); }
    if (m === "auto" && scene === "result" && res && !res.autoQueued && (res.won || mode === "practice")) { res.autoQueued = true; timers.push({ t: 2, r: () => { if (scene === "result") resultNext(); } }); }
    const sp = (m === "auto" ? 1.6 : 1) * spd;
    for (let i = timers.length - 1; i >= 0; i--) {
      const t = timers[i];
      if (t.fn) { t.t += dt * sp; const k = Math.min(1, t.t / t.dur); t.fn(k); if (k >= 1) { timers.splice(i, 1); t.r(); } }
      else { t.t -= dt * sp; if (t.t <= 0) { timers.splice(i, 1); t.r(); } }
    }
    shake = Math.max(0, shake - dt * 40); flash = Math.max(0, flash - dt * 1.5);
    if (B) {
      if (B.banner) { B.banner.t += dt; if (B.banner.t > 1.3) B.banner = null; }
      B.logT += dt;
      for (const s of [1, 2]) { const p = B.spr[s]; p.flash = Math.max(0, p.flash - dt * 5); }
      B.pops = B.pops.filter(p => (p.t += dt) < p.life);
      B.fx = B.fx.filter(f => (f.t += dt) < f.life);
      for (const pj of B.projs) pj.t += dt * sp;
      B.beams = B.beams.filter(b => (b.t += dt) < b.life);
      for (const s of [1, 2]) for (const p of B.st.teams[s]) { if (p.hpDraw == null) p.hpDraw = p.hpShow; p.hpDraw = lerp(p.hpDraw, p.hpShow, Math.min(1, dt * 8)); }
    }
    if (res) res.t += dt;
  }

  // ---------------- drawing ----------------
  function draw(c) {
    buttons = [];
    c.save();
    if (shake > 0 && shell.opt.shake) c.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    if (!loaded) { c.fillStyle = "#07040f"; c.fillRect(0, 0, W, H); txt(c, "LOADING PETS...", W / 2, H / 2, 40, "#7cff5a", "center", FONT_DISPLAY); c.restore(); return; }
    if (scene === "pick") drawPicker(c);
    else if (B) { drawBattle(c); if (scene === "result") drawResult(c); }
    else { c.fillStyle = "#07040f"; c.fillRect(0, 0, W, H); }
    if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash})`; c.fillRect(0, 0, W, H); }
    c.restore();
    if (shell.dev !== "touch" && shell.canPlay() && buttons[focus]) { const b = buttons[focus]; c.save(); c.strokeStyle = "#ffd93a"; c.lineWidth = 4; c.shadowColor = "#ffd93a"; c.shadowBlur = 14; rr(c, b.x - 5, b.y - 5, b.w + 10, b.h + 10, 14); c.stroke(); c.restore(); }
    if (focus >= buttons.length) focus = 0;
  }
  function txt(c, s, x, y, size, col, align = "left", font = FONT_UI, stroke = true) {
    c.font = `${size}px ${font}`; c.textAlign = align; c.textBaseline = "middle";
    if (stroke) { c.lineWidth = Math.max(3, size / 7); c.strokeStyle = "rgba(5,3,12,.92)"; c.lineJoin = "round"; c.strokeText(s, x, y); }
    c.fillStyle = col; c.fillText(s, x, y);
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function btn(c, b) {
    buttons.push(b);
    const on = buttons.length - 1 === hover && shell.dev !== "touch";
    c.save();
    c.globalAlpha = b.off ? 0.45 : 1;
    const g = c.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, b.bg || "rgba(40,20,80,.92)"); g.addColorStop(1, b.bg2 || "rgba(14,8,34,.95)");
    rr(c, b.x, b.y, b.w, b.h, b.r || 14); c.fillStyle = g; c.fill();
    c.lineWidth = b.sel ? 4 : 2; c.strokeStyle = b.sel ? "#7cff5a" : (b.edge || "rgba(255,255,255,.35)"); if (on) c.strokeStyle = "#fff"; c.stroke();
    if (b.draw) b.draw(c, b);
    else if (b.label) txt(c, b.label, b.x + b.w / 2, b.y + b.h / 2, b.size || 26, b.col || "#fff", "center", b.font || FONT_UI);
    c.restore();
  }
  function petCell(c, key, row, frame, x, y, size, alpha = 1) {
    const im = IMG["pet_" + key]; if (!im) return;
    const C = D.PETS[key].cell, col = frame == null ? 0 : 1 + (frame % 8);
    c.globalAlpha = alpha; c.drawImage(im, col * C, row * C, C, C, x, y, size, size); c.globalAlpha = 1;
  }
  function portrait(c, key, x, y, size, o = {}) {
    c.save();
    c.beginPath(); c.arc(x + size / 2, y + size / 2, size / 2, 0, TAU); c.fillStyle = o.bg || "rgba(10,6,24,.85)"; c.fill();
    c.clip();
    if (o.dead) c.filter = "grayscale(1) brightness(.5)";
    const d = D.PETS[key], im = IMG["pet_" + key], C = d.cell, [x0, y0, x1, y1] = d.bbox || [0, 0, 1, 1];
    const bw = x1 - x0, bh = y1 - y0, side = Math.max(bw, Math.min(bh, bw * 1.5)) * 1.12, cx = (x0 + x1) / 2, top = Math.max(0, y0 - side * 0.06);
    if (im) c.drawImage(im, (cx - side / 2) * C, 2 * C + top * C, side * C, side * C, x, y, size, size);
    c.filter = "none";
    c.restore();
    c.beginPath(); c.arc(x + size / 2, y + size / 2, size / 2 - 1, 0, TAU); c.lineWidth = o.lw || 3; c.strokeStyle = o.ring || famCol(d.fam); c.stroke();
    if (o.hp != null) { c.beginPath(); c.arc(x + size / 2, y + size / 2, size / 2 + 4, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(o.hp, 0, 1)); c.lineWidth = 5; c.strokeStyle = o.hp > .5 ? "#6aff8a" : o.hp > .25 ? "#ffd23a" : "#ff5a6a"; c.stroke(); }
  }

  // ---- team picker
  function drawPicker(c) {
    const bgKey = "arena_" + (pick.sel || "gizmo");
    if (IMG[bgKey]) { c.drawImage(IMG[bgKey], 0, -40, W, 640); }
    c.fillStyle = "rgba(6,3,16,.78)"; c.fillRect(0, 0, W, H);
    if (IMG.logo) c.drawImage(IMG.logo, 18, 4, 160, 80);
    txt(c, mode === "gauntlet" ? (run && run.fight ? "GAUNTLET" : "PICK YOUR GAUNTLET TEAM") : "PICK YOUR TEAM", 196, 44, 34, "#fff", "left", FONT_DISPLAY);
    // grid 5x4
    const gx = 22, gy = 96, cw = 132, ch = 140, gap = 8;
    D.ORDER.forEach((k, i) => {
      const col = i % 5, row = Math.floor(i / 5), x = gx + col * (cw + gap), y = gy + row * (ch + gap), d = D.PETS[k];
      const inTeam = pick.team.indexOf(k);
      btn(c, { id: "pet:" + k, x, y, w: cw, h: ch, sel: pick.sel === k, edge: famCol(d.fam) + "99", bg: inTeam >= 0 ? "rgba(40,90,40,.92)" : undefined,
        act: () => { if (pick.sel === k || shell.dev === "touch") togglePet(k); pick.sel = k; snd("select", 0.4); },
        draw: (c, b) => {
          const s = Math.min(130, 108 * (d.height || 1) * (d.cellScale || 1.2) / 1.2 * 1.15);
          petCell(c, k, 0, null, b.x + b.w / 2 - s / 2, b.y + b.h - 26 - s * (1 - (d.feet || .1)), s);
          txt(c, d.name.replace("Baby ", "").toUpperCase(), b.x + b.w / 2, b.y + b.h - 14, 17, "#fff", "center");
          txt(c, FAM_ICON[d.fam] || "", b.x + 16, b.y + 18, 18, famCol(d.fam), "center");
          if (inTeam >= 0) { c.beginPath(); c.arc(b.x + b.w - 18, b.y + 18, 14, 0, TAU); c.fillStyle = "#7cff5a"; c.fill(); txt(c, String(inTeam + 1), b.x + b.w - 18, b.y + 19, 18, "#05040a", "center", FONT_UI, false); }
        } });
    });
    // details panel
    const px = 736, py = 96, pw = 522, d = D.PETS[pick.sel];
    c.fillStyle = "rgba(18,10,40,.9)"; rr(c, px, py, pw, 352, 16); c.fill(); c.strokeStyle = famCol(d.fam); c.lineWidth = 2; c.stroke();
    txt(c, d.name.toUpperCase(), px + 18, py + 28, 30, "#fff", "left", FONT_DISPLAY);
    txt(c, `${FAM_ICON[d.fam]} ${d.fam.toUpperCase()}`, px + 18, py + 62, 20, famCol(d.fam));
    txt(c, `HP ${d.hp}   POWER ${d.power}   SPEED ${d.speed}`, px + pw - 18, py + 62, 17, "#cfd6ff", "right");
    wrapText(c, D.PASSIVE[d.fam], px + 18, py + 92, pw - 36, 17, "#ffd98a", 21);
    d.abilities.forEach((ab, i) => {
      const y = py + 140 + i * 68;
      c.fillStyle = "rgba(255,255,255,.06)"; rr(c, px + 12, y, pw - 24, 62, 10); c.fill();
      txt(c, ab.name.toUpperCase(), px + 24, y + 18, 20, famCol(ab.type));
      const dmg = ab.base ? `${ab.base * (ab.hits || 1)} dmg${ab.hits > 1 ? ` (${ab.hits} hits)` : ""}` : ab.self ? "self" : "";
      txt(c, `${ab.type.toUpperCase()}${dmg ? " · " + dmg : ""}${ab.cd ? ` · ${ab.cd}r cooldown` : ""}`, px + pw - 24, y + 18, 14, "#9aa6c8", "right");
      wrapText(c, ab.desc, px + 24, y + 42, pw - 48, 14, "#dfe4ff", 17, 1);
    });
    // team slots
    txt(c, "YOUR TEAM", px, 474, 20, "#7cff5a");
    for (let i = 0; i < 3; i++) {
      const k = pick.team[i], x = px + 130 + i * 92;
      btn(c, { id: "slot" + i, x, y: 452, w: 80, h: 80, r: 40, bg: "rgba(10,6,24,.9)", act: () => { if (k) { pick.team.splice(i, 1); snd("miss", 0.5); } },
        draw: (c, b) => { if (k) portrait(c, k, b.x, b.y, b.w); else txt(c, String(i + 1), b.x + 40, b.y + 40, 30, "#556", "center"); } });
    }
    txt(c, shell.dev === "touch" ? "TAP A PET TO ADD / REMOVE · TAP A SLOT TO REMOVE" : "PICK = ADD / REMOVE · SLOT = REMOVE", px + pw, 548, 13, "#9aa6c8", "right");
    // fight buttons
    const ready = pick.team.length === 3;
    if (mode === "gauntlet") {
      btn(c, { id: "fight", x: px, y: 566, w: pw, h: 120, off: !ready, bg: "#1f7a2a", bg2: "#0d3a14", edge: "#7cff5a", act: () => goFight(),
        draw: (c, b) => { txt(c, "START GAUNTLET ▶", b.x + b.w / 2, b.y + 48, 36, "#fff", "center", FONT_DISPLAY); txt(c, `BEST ${fmt(shell.store.get("best", 0))}`, b.x + b.w / 2, b.y + 90, 18, "#c8ffb8", "center"); } });
    } else {
      btn(c, { id: "fight", x: px, y: 566, w: 196, h: 120, off: !ready, bg: "#1f7a2a", bg2: "#0d3a14", edge: "#7cff5a", act: () => goFight("random"),
        draw: (c, b) => { txt(c, "FIGHT!", b.x + b.w / 2, b.y + 44, 32, "#fff", "center", FONT_DISPLAY); txt(c, "RANDOM TEAM", b.x + b.w / 2, b.y + 80, 15, "#c8ffb8", "center"); const r = rec(); txt(c, `${r.w}-${r.l}`, b.x + b.w / 2, b.y + 102, 15, "#fff", "center"); } });
      const br = shell.store.get("boss", {});
      D.BOSSES.forEach((k, i) => {
        const tier = ["EASY", "MEDIUM", "HARD"][i], r = br[k] || { w: 0, l: 0 };
        btn(c, { id: "boss:" + k, x: px + 206 + i * 106, y: 566, w: 100, h: 120, off: !ready, bg: "#5a1030", bg2: "#240614", edge: "#ff6fb5", act: () => goFight(k),
          draw: (c, b) => { portrait(c, k, b.x + 20, b.y + 6, 60, { ring: "#ff6fb5" }); txt(c, D.PETS[k].name.toUpperCase().replace("MECHA-", "MECHA "), b.x + b.w / 2, b.y + 80, 12, "#fff", "center"); txt(c, `${tier} · ${r.w}-${r.l}`, b.x + b.w / 2, b.y + 102, 12, "#ffb8d8", "center"); } });
      });
    }
  }
  function togglePet(k) {
    const i = pick.team.indexOf(k);
    if (i >= 0) pick.team.splice(i, 1);
    else if (pick.team.length < 3) pick.team.push(k);
    else { pick.team[2] = k; }
  }
  function wrapText(c, s, x, y, w, size, col, lh, maxLines = 9) {
    c.font = `${size}px ${FONT_UI}`; const words = String(s || "").split(" "); let line = "", n = 0;
    for (const wd of words) { const t = line ? line + " " + wd : wd; if (c.measureText(t).width > w && line) { txt(c, line, x, y + n * lh, size, col, "left", FONT_UI, false); line = wd; n++; if (n >= maxLines) return; } else line = t; }
    if (line && n < maxLines) txt(c, line, x, y + n * lh, size, col, "left", FONT_UI, false);
  }

  // ---- battle
  function drawBattle(c) {
    const st = B.st, ak = "arena_" + st.arena;
    if (IMG[ak]) c.drawImage(IMG[ak], 0, -96, W, 640); else { c.fillStyle = "#123"; c.fillRect(0, 0, W, 544); }
    const vg = c.createLinearGradient(0, 0, 0, 200); vg.addColorStop(0, "rgba(0,0,0,.55)"); vg.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = vg; c.fillRect(0, 0, W, 200);
    // shadows + sprites
    for (const s of [1, 2]) {
      const sp = B.spr[s];
      c.save(); c.globalAlpha = 0.35 * sp.alpha; c.fillStyle = "#000"; c.beginPath(); c.ellipse(sp.home + sp.x, GROUND + 4, sp.size * 0.28 * (1 - Math.min(.5, -sp.y / 300)), sp.size * 0.07, 0, 0, TAU); c.fill(); c.restore();
    }
    const t = time;
    for (const s of [1, 2]) {
      const sp = B.spr[s], key = sp.key, size = sp.size;
      const breathe = sp.frame == null && !sp.down ? Math.sin(t * 2.4 + s) * 0.018 : 0;
      c.save();
      c.translate(sp.home + sp.x, GROUND + size * sp.feet + sp.y);
      c.rotate(sp.rot); c.scale(1 + breathe * 0.5, 1 - breathe);
      if (sp.glow) { c.shadowColor = sp.glow; c.shadowBlur = 30; }
      petCell(c, key, s === 1 ? 0 : 1, sp.frame, -size / 2, -size, size, sp.alpha);
      if (sp.flash > 0) { c.globalCompositeOperation = "lighter"; petCell(c, key, s === 1 ? 0 : 1, sp.frame, -size / 2, -size, size, sp.flash * 0.7); }
      c.restore();
      // persistent aura looks
      const p = petOn(s);
      if (p.alive && E.aura(p, "shield")) { const [cx, cy] = center(s); const im = tinted("shield", "#8af"); if (im) { c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 0.35 + 0.1 * Math.sin(t * 4); c.drawImage(im, cx - size * 0.45, cy - size * 0.45, size * 0.9, size * 0.9); c.restore(); } }
      if (p.alive && E.aura(p, "stun")) { const [cx, cy] = center(s); const im = IMG.fx_stars; if (im) { c.save(); c.translate(cx, cy - size * 0.42); c.rotate(t * 3); c.drawImage(im, -36, -36, 72, 72); c.restore(); } }
    }
    // beams
    for (const b of B.beams) {
      const k = b.t / b.life, a = k < .2 ? k / .2 : 1 - (k - .2) / .8;
      c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = a; c.strokeStyle = b.col; c.lineCap = "round";
      c.lineWidth = 26; c.shadowColor = b.col; c.shadowBlur = 30; c.beginPath(); c.moveTo(b.ax, b.ay); c.lineTo(b.bx, b.by); c.stroke();
      c.lineWidth = 8; c.strokeStyle = "#fff"; c.stroke(); c.restore();
    }
    // projectiles
    for (const pj of B.projs) {
      const k = clamp(pj.t / pj.dur, 0, 1), x = lerp(pj.ax, pj.bx, k), y = lerp(pj.ay, pj.by, k) - pj.arc * 2.2 * Math.sin(k * Math.PI) + (pj.wobble ? Math.sin(k * 20) * 14 : 0);
      const im = tinted(pj.img, pj.col), s = pj.big ? 110 : 76;
      if (im) { c.save(); c.translate(x, y); if (pj.spin) c.rotate(k * 14); if (pj.add) c.globalCompositeOperation = "lighter"; c.drawImage(im, -s / 2, -s / 2, s, s); c.restore(); }
    }
    // fx
    for (const f of B.fx) {
      const k = f.t / f.life, im = tinted(f.img, f.col); if (!im) continue;
      const s = f.size * (1 + f.grow * k);
      c.save(); c.translate(f.x, f.y + f.vy * f.t); c.rotate(f.rot); c.globalAlpha = 1 - k; if (f.add) c.globalCompositeOperation = "lighter"; c.drawImage(im, -s / 2, -s / 2, s, s); c.restore();
    }
    // HUD panels
    for (const s of [1, 2]) drawSideHud(c, s);
    txt(c, B.demo ? "" : `ROUND ${B.roundShow || 1}`, W / 2, 30, 22, "#fff", "center", FONT_DISPLAY);
    if (run && !B.demo) txt(c, `FIGHT ${run.fight} · ${fmt(run.score)}`, W / 2, 60, 17, "#ffd93a", "center");
    if (!B.demo && scene === "battle") btn(c, { id: "speed", x: W / 2 - 44, y: run ? 76 : 52, w: 88, h: 44, r: 22, label: spd === 2 ? "▶▶ 2X" : "▶ 1X", size: 18, col: spd === 2 ? "#ffd93a" : "#fff",
      act: () => { spd = spd === 2 ? 1 : 2; shell.store.set("speed", spd); snd("select", 0.4); } });
    // pops
    for (const p of B.pops) {
      const k = p.t / p.life, sc = k < .12 ? 0.6 + k / .12 * 0.5 : 1.1 - Math.min(.1, (k - .12));
      c.save(); c.globalAlpha = k > .7 ? 1 - (k - .7) / .3 : 1; c.translate(p.x, p.y - 70 * ease(Math.min(1, k * 1.4))); c.scale(sc, sc);
      txt(c, p.text, 0, 0, p.size, p.col, "center", FONT_DISPLAY); c.restore();
    }
    if (B.banner) {
      const k = B.banner.t / 1.3, a = k < .15 ? k / .15 : k > .75 ? 1 - (k - .75) / .25 : 1;
      c.save(); c.globalAlpha = a; const sc = k < .15 ? 1.6 - .6 * k / .15 : 1;
      c.translate(W / 2, 250); c.scale(sc, sc); txt(c, B.banner.a, 0, 0, 72, "#fff", "center", FONT_DISPLAY); if (B.banner.b) txt(c, B.banner.b, 0, 56, 24, "#ffd93a", "center"); c.restore();
    }
    if (!B.demo) drawControls(c);
    else { c.fillStyle = "rgba(4,2,12,.35)"; c.fillRect(0, 0, W, H); }
  }
  function drawSideHud(c, s) {
    const st = B.st, p = petOn(s), d = D.PETS[p.key], left = s === 1, inset = left ? 0 : shell.hudInset;
    const w = 430, x = left ? 18 : W - 18 - w - inset, y = 14;
    c.fillStyle = "rgba(8,4,20,.78)"; rr(c, x, y, w, 84, 12); c.fill(); c.strokeStyle = famCol(d.fam) + "aa"; c.lineWidth = 2; c.stroke();
    txt(c, d.name.toUpperCase(), left ? x + 14 : x + w - 14, y + 20, 22, "#fff", left ? "left" : "right", FONT_DISPLAY);
    txt(c, `${FAM_ICON[d.fam]} ${d.fam.toUpperCase()}${p.boss ? " · BOSS" : ""}`, left ? x + w - 14 : x + 14, y + 20, 15, famCol(d.fam), left ? "right" : "left");
    const hp = clamp((p.hpDraw ?? p.hpShow) / p.maxhp, 0, 1), bx = x + 14, by = y + 40, bw = w - 28;
    c.fillStyle = "rgba(255,255,255,.12)"; rr(c, bx, by, bw, 20, 8); c.fill();
    const g = c.createLinearGradient(bx, 0, bx + bw, 0); const hc = hp > .5 ? ["#3adf6a", "#9aff7a"] : hp > .25 ? ["#e0a020", "#ffd23a"] : ["#d02a3a", "#ff6a6a"];
    g.addColorStop(0, hc[0]); g.addColorStop(1, hc[1]); c.fillStyle = g; if (hp > 0) { rr(c, left ? bx : bx + bw * (1 - hp), by, Math.max(8, bw * hp), 20, 8); c.fill(); }
    txt(c, `${fmt(Math.max(0, p.hpShow))} / ${fmt(p.maxhp)}`, x + w / 2, by + 10, 15, "#fff", "center");
    // auras
    let ax = left ? x + 14 : x + w - 14;
    for (const a of p.auras.filter(a => a.turns > 0)) {
      const word = (AURA_WORD[a.kind] || a.kind).replace("!", "") + (a.kind === "stun" ? "" : ` ${a.turns}`);
      c.font = `13px ${FONT_UI}`; const tw = c.measureText(word).width + 14;
      const good = ["dmgUp", "shield", "dodge", "hot"].includes(a.kind);
      c.fillStyle = good ? "rgba(60,160,80,.85)" : "rgba(170,50,80,.85)"; rr(c, left ? ax : ax - tw, y + 64, tw, 16, 8); c.fill();
      txt(c, word, left ? ax + tw / 2 : ax - tw / 2, y + 72, 13, "#fff", "center", FONT_UI, false);
      ax += left ? tw + 6 : -tw - 6;
    }
    // team dots
    if (st.teams[s].length > 1) st.teams[s].forEach((tp, i) => {
      const sz = 40, px = left ? x + i * (sz + 8) : x + w - sz - i * (sz + 8), py = y + 94;
      portrait(c, tp.key, px, py, sz, { dead: !tp.alive, hp: tp.alive ? (tp.hpDraw ?? tp.hpShow) / tp.maxhp : null, lw: B.cur[s] === i + 1 ? 4 : 2, ring: B.cur[s] === i + 1 ? "#fff" : undefined });
    });
  }
  function drawControls(c) {
    const st = B.st, y0 = 548;
    c.fillStyle = "rgba(6,3,16,.9)"; c.fillRect(0, y0 - 12, W, H - y0 + 12);
    c.fillStyle = "rgba(124,255,90,.35)"; c.fillRect(0, y0 - 12, W, 2);
    // log
    const logLine = B.log[B.log.length - 1] || "";
    txt(c, logLine, 24, y0 - 34, 22, "#fff", "left");
    const waiting = B.busy || st.over || scene !== "battle";
    const needPick = st.needSwap[1] && !B.repl && !waiting;
    const me = playerPet(), foe = st.pets[2];
    me.d.abilities.slice(0, 3).forEach((ab, i) => {
      const cd = me.cd[i], usable = !waiting && !needPick && E.usable(st, 1, i + 1, me);
      const [dmg, mult] = ab.base ? E.damage(me, foe, ab.base * (ab.hits || 1), ab.type) : [0, 1];
      btn(c, { id: "ab" + i, x: 18 + i * 272, y: y0 + 6, w: 260, h: 150, off: !usable, edge: famCol(ab.type), act: () => choose(i + 1),
        bg: mult > 1 ? "rgba(90,50,10,.95)" : undefined,
        draw: (c, b) => {
          txt(c, ab.name.toUpperCase(), b.x + 14, b.y + 26, ab.name.length > 15 ? 19 : 23, famCol(ab.type));
          txt(c, `${FAM_ICON[ab.type] || ""} ${ab.type.toUpperCase()}`, b.x + 14, b.y + 56, 15, "#cfd6ff");
          if (ab.base) txt(c, `~${fmt(dmg)}${ab.hits > 1 ? ` (${ab.hits}x)` : ""}`, b.x + b.w - 14, b.y + 56, 20, "#fff", "right");
          else txt(c, ab.self ? "SELF" : "", b.x + b.w - 14, b.y + 56, 17, "#9aff9a", "right");
          if (mult > 1) txt(c, "STRONG!", b.x + 14, b.y + 86, 18, "#ff9a3a"); else if (mult < 1) txt(c, "WEAK", b.x + 14, b.y + 86, 18, "#8a94a8");
          if (ab.acc && ab.acc < 100) txt(c, `${ab.acc}% HIT`, b.x + b.w - 14, b.y + 86, 15, "#9aa6c8", "right");
          wrapText(c, ab.desc, b.x + 14, b.y + 114, b.w - 28, 13, "#b8c0e0", 15, 2);
          if (cd > 0) { c.fillStyle = "rgba(0,0,0,.55)"; rr(c, b.x, b.y, b.w, b.h, 14); c.fill(); txt(c, String(cd), b.x + b.w / 2, b.y + b.h / 2, 64, "#fff", "center", FONT_DISPLAY); }
        } });
    });
    btn(c, { id: "pass", x: 838, y: y0 + 6, w: 110, h: 150, off: waiting || needPick, label: "PASS", size: 22, act: passTurn });
    // team swap
    const tx = 962;
    txt(c, needPick ? "PICK YOUR NEXT PET!" : "TAP TO SWAP (USES TURN)", tx + 150, y0 + 14, needPick ? 18 : 13, needPick ? "#ffd93a" : "#9aa6c8", "center");
    st.teams[1].forEach((p, i) => {
      const isActive = st.active[1] === i + 1, chosen = B.repl === i + 1;
      const can = !waiting && p.alive && !isActive;
      btn(c, { id: "sw" + i, x: tx + i * 100, y: y0 + 34, w: 94, h: 122, off: !can && !(isActive && p.alive), sel: chosen || (isActive && p.alive && !st.needSwap[1]), r: 12,
        bg: needPick && p.alive && st.active[1] !== i + 1 ? `rgba(120,100,20,${0.7 + 0.25 * Math.sin(time * 6)})` : undefined,
        act: () => swapTo(i + 1),
        draw: (c, b) => { portrait(c, p.key, b.x + 13, b.y + 8, 68, { dead: !p.alive, hp: p.alive ? (p.hpDraw ?? p.hpShow) / p.maxhp : null }); txt(c, D.PETS[p.key].name.replace("Baby ", "").toUpperCase(), b.x + b.w / 2, b.y + 104, 14, p.alive ? "#fff" : "#778", "center"); } });
    });
  }

  // ---- results
  function drawResult(c) {
    const k = Math.min(1, res.t / 0.4);
    c.fillStyle = `rgba(4,2,12,${0.72 * k})`; c.fillRect(0, 0, W, H);
    const won = res.won;
    c.save(); c.globalAlpha = k;
    txt(c, won ? "VICTORY!" : "DEFEAT", W / 2, 96, 96, won ? "#7cff5a" : "#ff5a6a", "center", FONT_DISPLAY);
    const sub = res.boss ? (won ? `YOU BEAT ${D.PETS[res.boss].name.toUpperCase()}!` : `${D.PETS[res.boss].name.toUpperCase()} WINS THIS TIME`) : won ? "YOUR TEAM WINS" : "YOUR TEAM WAS KNOCKED OUT";
    txt(c, sub, W / 2, 166, 26, "#fff", "center");
    const rows = [["DAMAGE DEALT", res.stats[1].dealt, res.stats[2].dealt], ["DAMAGE TAKEN", res.stats[1].taken, res.stats[2].taken], ["HEALING", res.stats[1].healed, res.stats[2].healed],
      ["BIGGEST HIT", res.stats[1].biggest, res.stats[2].biggest], ["KNOCKOUTS", res.stats[1].kos, res.stats[2].kos], ["CRITS", res.stats[1].crits, res.stats[2].crits], ["DODGES", res.stats[1].dodges, res.stats[2].dodges], ["MISSES", res.stats[1].misses, res.stats[2].misses]];
    const tx = 330, tw = 620;
    c.fillStyle = "rgba(20,10,44,.9)"; rr(c, tx, 196, tw, 300, 16); c.fill();
    txt(c, "YOU", tx + 360, 220, 18, "#7cff5a", "center"); txt(c, "FOE", tx + 520, 220, 18, "#ff6fb5", "center");
    rows.forEach((r, i) => { const y = 252 + i * 30; txt(c, r[0], tx + 24, y, 18, "#cfd6ff"); txt(c, fmt(r[1]), tx + 360, y, 20, "#fff", "center"); txt(c, fmt(r[2]), tx + 520, y, 20, "#fff", "center"); });
    let line;
    if (mode === "gauntlet") line = won ? `+${fmt(res.gained)} POINTS · SCORE ${fmt(run.score)} · ${res.rounds} ROUNDS` : `RUN OVER · FINAL SCORE ${fmt(run.score)}`;
    else { const r = rec(); line = `RECORD ${r.w}-${r.l}`; if (res.boss) { const b = (shell.store.get("boss", {})[res.boss]) || { w: 0, l: 0 }; line += ` · VS ${D.PETS[res.boss].name.toUpperCase()} ${b.w}-${b.l}`; } }
    txt(c, line, W / 2, 528, 24, "#ffd93a", "center");
    c.restore();
    if (k < 1) return;
    if (mode === "gauntlet") {
      if (won) btn(c, { id: "next", x: W / 2 - 200, y: 566, w: 400, h: 110, bg: "#1f7a2a", bg2: "#0d3a14", edge: "#7cff5a", act: resultNext,
        draw: (c, b) => { const n = run.fight + 1; txt(c, "NEXT FIGHT ▶", b.x + b.w / 2, b.y + 44, 34, "#fff", "center", FONT_DISPLAY); txt(c, n % 5 === 0 ? `FIGHT ${n}: BOSS!` : `FIGHT ${n} · YOUR TEAM IS HEALED`, b.x + b.w / 2, b.y + 84, 17, "#c8ffb8", "center"); } });
    } else {
      btn(c, { id: "again", x: W / 2 - 330, y: 566, w: 320, h: 110, bg: "#1f7a2a", bg2: "#0d3a14", edge: "#7cff5a", act: () => { const foe = res.boss || "random"; res = null; goFight(foe); }, label: res.boss ? "REMATCH" : "FIGHT AGAIN", size: 32, font: FONT_DISPLAY });
      btn(c, { id: "team", x: W / 2 + 10, y: 566, w: 320, h: 110, act: () => { res = null; openPicker(); }, label: "CHANGE TEAM", size: 30, font: FONT_DISPLAY });
    }
  }

  // ---------------- contract ----------------
  const contract = shell.contract();
  const base = contract.destroy;
  contract.destroy = () => { canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); base(); };
  contract._up = { get B() { return B; }, get scene() { return scene; }, get pick() { return pick; }, get run() { return run; }, get res() { return res; }, choose, swapTo, goFight, openPicker, setMode: m => { mode = m; }, set spd(v) { spd = v; } };
  return contract;
}
