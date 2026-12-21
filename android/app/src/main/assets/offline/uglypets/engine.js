/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
// UGLY PETS battle rules: a straight port of the Ugly Pets Pack addon's BattleEngine.lua, so the phone game and the
// WoW addon fight exactly the same way (same seed + same picks = same battle).
// Sides are 1 and 2; team slots are 1..3 (as in the addon). A pick is repl*10 + act: act 0 pass, 1-3 ability,
// 4-6 swap to team slot 1-3 (uses the turn); repl = who comes in for free after a K.O.
// One difference from the addon: a boss fights alone and never swaps, so for a boss act 4 is its 4th ability
// (the addon read it as a swap and the boss passed, so its heal never fired).
import { D } from "./data.js";
const B = D;

export function newRng(seed) {
  let s = Math.floor(seed) % 2147483647;
  if (s <= 0) s += 2147483646;
  const r = {
    next() { s = (s * 16807) % 2147483647; return s; },
    float() { return r.next() / 2147483647; },
    int(a, b) { return a + (r.next() % (b - a + 1)); },
  };
  return r;
}

function newPet(key) {
  const d = B.PETS[key];
  if (!d) return null;
  return { key, d, fam: d.fam, maxhp: d.hp, hp: d.hp, power: d.power, speed: d.speed,
    cd: d.abilities.map(() => 0), auras: [], alive: true, boss: !!d.boss };
}

export function team(t) {
  if (typeof t === "string") t = t.split(",");
  const out = [], seen = new Set();
  for (const k of t || []) {
    if (B.PETS[k] && !seen.has(k) && out.length < 3) {
      if (B.PETS[k].boss) return [k];
      seen.add(k); out.push(k);
    }
  }
  return out;
}

/** opts.scale = {1:{hp,power}, 2:{...}} multipliers (gauntlet foes get tougher) */
export function create(teamA, teamB, seed, opts = {}) {
  const ta = team(teamA), tb = team(teamB);
  if (!ta.length || !tb.length) return null;
  const st = { teams: { 1: [], 2: [] }, active: { 1: 1, 2: 1 }, pets: {}, rng: newRng(seed), round: 1, over: false, needSwap: {} };
  [ta, tb].forEach((keys, i) => {
    const side = i + 1, sc = opts.scale?.[side];
    keys.forEach((k, j) => {
      const p = newPet(k);
      if (sc) { p.maxhp = p.hp = Math.round(p.maxhp * (sc.hp || 1)); p.power = Math.round(p.power * (sc.power || 1)); }
      p.side = side; p.slot = j + 1;
      st.teams[side].push(p);
    });
    st.pets[side] = st.teams[side][0];
  });
  st.arenaSide = st.rng.int(1, 2);
  if (st.pets[1].boss) st.arenaSide = 1; else if (st.pets[2].boss) st.arenaSide = 2;
  st.defender = st.arenaSide;
  st.first = 3 - st.defender;
  st.arena = st.pets[st.arenaSide].key;
  return st;
}

export const alive = (st, side) => st.teams[side].filter(p => p.alive).length;
export function canSwap(st, side, slot) {
  const p = st.teams[side][slot - 1];
  return !!(p && p.alive && slot !== st.active[side] && !st.over);
}
function doSwap(st, side, slot, ev, forced) {
  const from = st.active[side];
  st.active[side] = slot;
  st.pets[side] = st.teams[side][slot - 1];
  ev.push({ t: "swap", side, from, to: slot, forced, key: st.pets[side].key, hp: st.pets[side].hp });
}
function firstAlive(st, side) {
  const i = st.teams[side].findIndex(p => p.alive);
  return i < 0 ? null : i + 1;
}
export function aura(p, kind) { return p.auras.find(a => a.kind === kind && a.turns > 0) || null; }
function addAura(p, a) {
  const i = p.auras.findIndex(x => x.kind === a.kind);
  if (i >= 0) p.auras[i] = a; else p.auras.push(a);
}
const pct = x => Math.floor(x + 0.5);

export function usable(st, side, idx, pet) {
  const p = pet || st.pets[side];
  const ab = p.d.abilities[idx - 1];
  return !!(ab && p.cd[idx - 1] <= 0 && p.alive && !st.over);
}

export function damage(att, tgt, base, typ, crit) {
  let d = base * (1 + att.power / 20), mult = 1;
  if (B.STRONG[typ] === tgt.fam) mult = 1.5; else if (B.WEAK[typ] === tgt.fam) mult = 0.66;
  d *= mult;
  const up = aura(att, "dmgUp"); if (up) d *= 1 + up.pct / 100;
  const dn = aura(att, "dmgDown"); if (dn) d *= 1 - dn.pct / 100;
  if (att.fam === "Beast" && att.hp < att.maxhp / 2) d *= 1.25;
  if (att.dragonBonus) d *= 1.5;
  const vu = aura(tgt, "vuln"); if (vu) d *= 1 + vu.pct / 100;
  const sh = aura(tgt, "shield"); if (sh) d *= 1 - sh.pct / 100;
  if (crit) d *= 1.5;
  if (tgt.fam === "Magic") d = Math.min(d, tgt.maxhp * 0.35);
  return [Math.floor(d), mult];
}

function heal(p, amt, ev, why) {
  if (!p.alive || p.undead) return;
  amt = Math.floor(Math.min(amt, p.maxhp - p.hp));
  if (amt <= 0) return;
  p.hp += amt;
  ev.push({ t: "heal", side: p.side, amt, why, hp: p.hp });
}

function kill(st, p, ev) {
  if (p.hp > 0 || !p.alive || p.undead) return;
  if (p.fam === "Mechanical" && !p.revived) {
    p.revived = true; p.hp = pct(p.maxhp * 0.2);
    ev.push({ t: "revive", side: p.side, hp: p.hp }); return;
  }
  if (p.fam === "Undead" && !p.undeadUsed) {
    p.undeadUsed = true; p.undead = 2; p.hp = 0;
    ev.push({ t: "undead", side: p.side, hp: 0 }); return;
  }
  p.alive = false;
  ev.push({ t: "die", side: p.side });
  if (firstAlive(st, p.side)) st.needSwap[p.side] = true;
}

function hurt(st, att, tgt, amt, ev, typ, crit, mult, dot) {
  if (!tgt.alive) return 0;
  if (tgt.undead) { ev.push({ t: "immune", side: tgt.side }); return 0; }
  const before = tgt.hp;
  tgt.hp = Math.max(0, tgt.hp - amt);
  ev.push({ t: dot ? "dot" : "hit", side: tgt.side, amt, crit, mult, typ, hp: tgt.hp, aura: dot && dot !== true ? dot : null });
  if (att && !dot) {
    if (att.fam === "Humanoid") heal(att, att.maxhp * 0.04, ev, "passive");
    if (att.fam === "Dragonkin" && before >= tgt.maxhp / 2 && tgt.hp < tgt.maxhp / 2 && tgt.hp > 0) att.dragonNext = true;
  }
  kill(st, tgt, ev);
  return amt;
}

function dodgeChance(att, tgt) {
  let c = 0;
  if (tgt.speed > att.speed) c = Math.min(0.06, (tgt.speed - att.speed) / att.speed * 0.25);
  if (tgt.fam === "Flying" && tgt.hp > tgt.maxhp / 2) c += 0.10;
  const dg = aura(tgt, "dodge");
  if (dg) c += dg.pct / 100;
  return [c, dg];
}

function act(st, side, idx, ev) {
  const me = st.pets[side], foe = st.pets[3 - side];
  if (!me.alive || st.over) return;
  const stun = aura(me, "stun");
  if (stun) { stun.turns = 0; ev.push({ t: "stunned", side, sleep: stun.sleep }); return; }
  const ab = idx ? me.d.abilities[idx - 1] : null;
  if (!ab || me.cd[idx - 1] > 0) { ev.push({ t: "pass", side }); return; }
  me.cd[idx - 1] = (ab.cd || 0) + 1;
  ev.push({ t: "use", side, idx, name: ab.name, typ: ab.type });
  const eff = ab.effect;
  if (ab.self && eff) {
    if (eff.kind === "heal") heal(me, me.maxhp * eff.pct / 100, ev);
    else addAura(me, { kind: eff.kind, pct: eff.pct, base: eff.base, turns: eff.turns, power: me.power, typ: ab.type, from: side, name: ab.name });
    ev.push({ t: "aura", side, kind: eff.kind, name: ab.name });
    return;
  }
  let landed = false, total = 0;
  for (let h = 0; h < (ab.hits || 1); h++) {
    if (!foe.alive) continue;
    let acc = (ab.acc || 100) / 100;
    const ad = aura(me, "accDown");
    if (ad && me.fam !== "Elemental") acc *= 1 - ad.pct / 100;
    const roll = st.rng.float();
    if (roll > acc) { ev.push({ t: "miss", side: 3 - side }); continue; }
    const [dc, dg] = dodgeChance(me, foe);
    const droll = st.rng.float();
    if (droll < dc) {
      ev.push({ t: "dodge", side: 3 - side });
      if (dg && dg.pct >= 100) dg.turns = 0;
      continue;
    }
    const crit = st.rng.float() < 0.05;
    let base = ab.base || 0;
    if (eff && eff.kind === "execute" && foe.hp < foe.maxhp / 2) base *= 1 + eff.pct / 100;
    const [dmg, mult] = damage(me, foe, base, ab.type, crit);
    total += hurt(st, me, foe, dmg, ev, ab.type, crit, mult);
    landed = true;
  }
  me.dragonBonus = null;
  if (landed && eff) {
    if (eff.kind === "lifesteal") heal(me, total * eff.pct / 100, ev, "drain");
    else if (eff.onSelf) { addAura(me, { kind: eff.kind, pct: eff.pct, turns: eff.turns }); ev.push({ t: "aura", side, kind: eff.kind, name: ab.name }); }
    else if (eff.kind === "stun") {
      if (foe.fam === "Critter") ev.push({ t: "resist", side: 3 - side, why: "Critter" });
      else if (foe.alive) { addAura(foe, { kind: "stun", turns: 1, sleep: eff.sleep }); ev.push({ t: "aura", side: 3 - side, kind: "stun", name: ab.name }); }
    } else if (eff.kind === "dot") {
      if (foe.fam === "Elemental") ev.push({ t: "resist", side: 3 - side, why: "Elemental" });
      else if (foe.alive) { addAura(foe, { kind: "dot", base: eff.base, turns: eff.turns, power: me.power, typ: ab.type, from: side, name: ab.name }); ev.push({ t: "aura", side: 3 - side, kind: "dot", name: ab.name }); }
    } else if (eff.kind === "accDown" && foe.fam === "Elemental") ev.push({ t: "resist", side: 3 - side, why: "Elemental" });
    else if (eff.kind !== "execute" && foe.alive) { addAura(foe, { kind: eff.kind, pct: eff.pct, turns: eff.turns }); ev.push({ t: "aura", side: 3 - side, kind: eff.kind, name: ab.name }); }
  }
}

function checkOver(st, ev) {
  if (st.over) return true;
  const a = alive(st, 1) > 0, b = alive(st, 2) > 0;
  if (a && b) return false;
  st.over = true;
  st.winner = a ? 1 : b ? 2 : 0;
  ev.push({ t: "over", winner: st.winner });
  return true;
}

export function decode(pick) { pick = Math.floor(Number(pick) || 0); return [Math.floor(pick / 10), pick % 10]; }
const isSwap = (st, side, a) => a >= 4 && a <= 6 && !st.pets[side].boss;

export function resolve(st, pickA, pickB) {
  const ev = [];
  if (st.over) return ev;
  const repls = {}, acts = {};
  [repls[1], acts[1]] = decode(pickA);
  [repls[2], acts[2]] = decode(pickB);
  ev.push({ t: "round", round: st.round });
  const order = [st.first, 3 - st.first];
  for (const s of order) {
    if (st.needSwap[s]) {
      st.needSwap[s] = false;
      let slot = repls[s];
      if (!canSwap(st, s, slot)) slot = firstAlive(st, s);
      if (slot && slot !== st.active[s]) doSwap(st, s, slot, ev, true);
    }
  }
  for (const s of order) {
    const a = acts[s];
    if (isSwap(st, s, a)) { if (canSwap(st, s, a - 3)) doSwap(st, s, a - 3, ev, false); else ev.push({ t: "pass", side: s }); }
  }
  for (const s of [1, 2]) { const p = st.pets[s]; if (p.dragonNext) { p.dragonBonus = true; p.dragonNext = null; } }
  for (const s of order) {
    const a = acts[s];
    if (!isSwap(st, s, a)) act(st, s, a > 0 ? a : null, ev);
    if (checkOver(st, ev)) return ev;
  }
  for (const s of order) {
    const p = st.pets[s];
    for (const a of p.auras) {
      if (a.turns > 0 && p.alive) {
        if (a.kind === "dot") {
          const att = st.pets[a.from];
          let [d] = damage({ power: a.power, fam: "", hp: 1, maxhp: 1, auras: [] }, p, a.base, a.typ);
          if (p.fam === "Aquatic") d = Math.floor(d / 2);
          hurt(st, att, p, d, ev, a.typ, false, 1, a.name || true);
        } else if (a.kind === "hot") heal(p, a.base * (1 + a.power / 20), ev, a.name || "hot");
      }
    }
    if (checkOver(st, ev)) return ev;
  }
  for (const s of [1, 2]) {
    for (const p of st.teams[s]) {
      for (let i = 0; i < p.cd.length; i++) if (p.cd[i] > 0) p.cd[i]--;
      p.auras = p.auras.filter(a => { if (a.kind !== "stun") a.turns--; return a.turns > 0; });
      if (p.undead) {
        p.undead--;
        if (p.undead <= 0) {
          p.undead = null; p.alive = false; ev.push({ t: "die", side: s });
          if (firstAlive(st, s)) st.needSwap[s] = true;
        }
      }
    }
  }
  checkOver(st, ev);
  st.round++;
  if (st.round > 60 && !st.over) {
    st.over = true;
    const frac = side => { let h = 0, m = 0; for (const p of st.teams[side]) { h += p.hp; m += p.maxhp; } return h / m; };
    const a = frac(1), b = frac(2);
    st.winner = a > b ? 1 : b > a ? 2 : 0;
    ev.push({ t: "over", winner: st.winner, timeout: true });
  }
  return ev;
}

function matchup(att, def) {
  let best = 0.66;
  for (const ab of att.d.abilities) {
    if (ab.base) {
      const m = B.STRONG[ab.type] === def.fam ? 1.5 : B.WEAK[ab.type] === def.fam ? 0.66 : 1;
      if (m > best) best = m;
    }
  }
  return best;
}

/** computer pick for `side`: replacement after a K.O., sometimes swaps a hurt pet out, else the best usable move */
export function aiPick(st, side, rng) {
  const foe = st.pets[3 - side];
  let repl = 0, me = st.pets[side];
  if (st.needSwap[side]) {
    let bestS = null, bestV = -1;
    st.teams[side].forEach((p, i) => {
      if (p.alive && i + 1 !== st.active[side]) {
        const v = matchup(p, foe) * 2 - matchup(foe, p) + p.hp / p.maxhp + rng.float() * 0.3;
        if (v > bestV) { bestS = i + 1; bestV = v; }
      }
    });
    if (bestS) { repl = bestS; me = st.teams[side][bestS - 1]; }
  } else if (st.teams[side].length > 1 && me.hp < me.maxhp * 0.25 && rng.float() < 0.5) {
    for (let i = 0; i < st.teams[side].length; i++) {
      const p = st.teams[side][i];
      if (p.alive && i + 1 !== st.active[side] && p.hp > p.maxhp * 0.6) return 3 + i + 1;
    }
  }
  let best = 0, bestScore = -1;
  me.d.abilities.forEach((ab, i) => {
    if (!usable(st, side, i + 1, me)) return;
    let score;
    const eff = ab.effect;
    if (ab.self && eff) {
      if (eff.kind === "heal" || eff.kind === "hot") score = me.hp < me.maxhp * 0.45 ? 900 : 10;
      else if (eff.kind === "shield" || eff.kind === "dodge") score = me.hp < me.maxhp * 0.6 ? 400 : 120;
      else score = 260;
    } else {
      score = damage(me, foe, (ab.base || 0) * (ab.hits || 1), ab.type)[0] * (ab.acc || 100) / 100 + (eff ? 60 : 0);
    }
    score *= 0.85 + rng.float() * 0.3;
    if (score > bestScore) { best = i + 1; bestScore = score; }
  });
  return repl * 10 + best;
}

export { B as DATA };
