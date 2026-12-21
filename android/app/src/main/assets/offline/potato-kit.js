/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
// ArcadeGridz POTATO KIT: shared console-style pieces for potato-mode-ready games.
//  - pad helpers: gamepad.js turns pad buttons into synthetic (untrusted) key events; codes identify buttons
//  - remappable controller bindings saved per game
//  - SNES-style DOM menu stack (title / pause / options / controls / confirm) driven by pad, keyboard or mouse
// Menu buttons follow the Network convention: pad right button (SNES A, sends Escape) or Start/ZR = OK,
// pad bottom button (SNES B, sends Space) = BACK; keyboard Enter/Space = OK, Escape/Backspace = BACK.
export const PAD_BUTTONS=["Escape","Space","KeyZ","KeyX","ShiftLeft","KeyE","Tab","Enter","KeyM","KeyP"];
const DIRS={ArrowUp:"up",ArrowDown:"down",ArrowLeft:"left",ArrowRight:"right"};
const KB_DIRS={...DIRS,KeyW:"up",KeyS:"down",KeyA:"left",KeyD:"right"};
const LABELS={
 nintendo:{Escape:"A",Space:"B",KeyZ:"Y",KeyX:"X",ShiftLeft:"L",KeyE:"R",Tab:"ZL",Enter:"ZR",KeyM:"SELECT",KeyP:"START"},
 xbox:{Space:"A",Escape:"B",KeyZ:"X",KeyX:"Y",ShiftLeft:"LB",KeyE:"RB",Tab:"LT",Enter:"RT",KeyM:"VIEW",KeyP:"MENU"},
 playstation:{Space:"✕",Escape:"○",KeyZ:"□",KeyX:"△",ShiftLeft:"L1",KeyE:"R1",Tab:"L2",Enter:"R2",KeyM:"SHARE",KeyP:"OPTIONS"}};
export const isPad=e=>!!e&&e.isTrusted===false&&PAD_BUTTONS.concat(Object.keys(DIRS)).includes(e.code);
export const padDir=e=>DIRS[e.code]||null;
// SNES-style names unless the player picked (or plugged in) an Xbox / PlayStation pad
export function glyphStyle(){const s=window.ArcadeGridzPad?.settings?.().glyphs||"auto";if(s==="xbox"||s==="playstation"||s==="nintendo")return s;
 const p=[...(navigator.getGamepads?.()||[])].find(Boolean);const id=p?.id||"";
 return /054c|playstation|dualsense|dualshock/i.test(id)?"playstation":/xbox|xinput|045e/i.test(id)?"xbox":"nintendo"}
export const padLabel=code=>code?(LABELS[glyphStyle()][code]||code):"—";
export const anyPad=()=>[...(navigator.getGamepads?.()||[])].some(p=>p&&p.connected);

// ---------- remappable bindings ----------
// actions: [{id,label,def:"KeyZ"|null,fixed?:true}]
export function createBindings(storageKey,actions){
 const defs=Object.fromEntries(actions.map(a=>[a.id,a.def||null]));
 let map={...defs};try{Object.assign(map,JSON.parse(localStorage.getItem(storageKey)||"{}"))}catch{}
 for(const a of actions)if(a.fixed)map[a.id]=a.def;
 const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(map))}catch{}};
 return{actions,
  get:id=>map[id]||null,
  actionFor:code=>actions.find(a=>map[a.id]===code)?.id||null,
  set(id,code){const a=actions.find(x=>x.id===id);if(!a||a.fixed)return false;const fixedOwner=actions.find(x=>x.fixed&&x.def===code);if(fixedOwner)return false;
   const prev=map[id];for(const o of actions)if(o.id!==id&&map[o.id]===code)map[o.id]=prev||null;map[id]=code;save();return true},
  reset(){map={...defs};save()}}}

// ---------- SNES-style menu stack ----------
const CSS=`.pk-wrap{position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:rgba(3,2,12,.55);font-family:"Bahnschrift SemiCondensed","Bahnschrift","Arial Narrow","Segoe UI",sans-serif}
.pk-wrap.pk-clear{background:transparent}.pk-wrap[hidden]{display:none}
.pk-win{position:relative;min-width:520px;max-width:88%;max-height:92%;overflow:auto;padding:22px 30px 18px;border-radius:12px;background:linear-gradient(#3a5cd8,#0c1660);border:4px solid #fff;box-shadow:inset 0 0 0 3px #9aa6c8,8px 8px 0 rgba(0,0,0,.45);color:#fff;text-align:left}
.pk-win h2{margin:0 0 4px;text-align:center;font:800 40px/1.05 "Bahnschrift","Arial Black",sans-serif;color:#ffd93a;text-shadow:3px 3px 0 #000018;letter-spacing:.04em}
.pk-win .pk-sub{margin:0 0 12px;text-align:center;color:#9fe9ff;font-weight:800;font-size:18px;letter-spacing:.12em;text-shadow:2px 2px 0 #000018}
.pk-win .pk-body{margin:6px 0 12px;color:#e3e8ff;font-size:18px;line-height:1.45;text-shadow:2px 2px 0 #000018}
.pk-win .pk-body b{color:#ffd93a}
.pk-list{list-style:none;margin:6px 0 0;padding:0}
.pk-row{position:relative;display:flex;gap:24px;justify-content:space-between;align-items:center;padding:7px 14px 7px 46px;border-radius:6px;font-weight:800;font-size:24px;color:#c8d0f0;text-shadow:2px 2px 0 #000018;cursor:pointer;letter-spacing:.03em}
.pk-row.on{color:#fff;background:rgba(255,255,255,.1)}
.pk-row.on::before{content:"";position:absolute;left:10px;top:50%;width:24px;height:18px;margin-top:-9px;background:#fff;clip-path:polygon(0 25%,55% 25%,55% 0,100% 50%,55% 100%,55% 75%,0 75%);filter:drop-shadow(2px 2px 0 #1a1a2e);animation:pk-bob .5s steps(2) infinite alternate}
.pk-row.off{color:#6a74a0;cursor:default}
.pk-row i{font-style:normal;color:#9fe9ff;white-space:nowrap}.pk-row.on i{color:#ffd93a}
.pk-row small{display:block;font-size:14px;color:#9aa6c8;font-weight:600;letter-spacing:.02em}
.pk-row.pk-wait i{color:#ff6fb5;animation:pk-blink .5s steps(2) infinite}
.pk-foot{display:flex;gap:18px;justify-content:flex-end;margin-top:14px;color:#c8d0f0;font-weight:800;font-size:15px;letter-spacing:.06em}
.pk-foot kbd{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 7px;margin-right:6px;border-radius:13px;background:#e8ecff;color:#05040a;font:800 13px sans-serif}
.pk-foot .pk-ok kbd{background:#3aff9a}.pk-foot .pk-back kbd{background:#ff5468;color:#fff}
.pk-hero{text-align:center;margin:-4px 0 8px}
.pk-compact{padding-top:16px;padding-bottom:12px}.pk-compact h2{font-size:32px}.pk-compact .pk-sub{margin-bottom:6px;font-size:15px}.pk-compact .pk-row{font-size:19px;padding:3px 14px 3px 46px}.pk-compact .pk-row small{display:none}.pk-tip{display:none;margin:8px 0 0;min-height:2.6em;text-align:center;font-size:14px;line-height:1.3;color:#9aa6c8;font-weight:600}.pk-compact .pk-tip{display:block}.pk-row:not(.on) .pk-ar{visibility:hidden}.pk-ar{font-weight:inherit}.pk-compact .pk-foot{margin-top:8px}
@keyframes pk-bob{to{transform:translateX(4px)}}@keyframes pk-blink{50%{opacity:.2}}
@media(prefers-reduced-motion:reduce){.pk-row.on::before,.pk-row.pk-wait i{animation:none}}`;
let cssOn=false;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// screen: {title, sub?, body?(html), hero?(html), clear?:bool, items:[{label, hint?, value?:()=>str, act?, left?, right?, off?:()=>bool}], back?:()=>void|false, start?:()=>void}
export function createMenu(host,{sfx=()=>{},scale=null}={}){
 if(!cssOn){const s=document.createElement("style");s.textContent=CSS;document.head.appendChild(s);cssOn=true}
 const wrap=document.createElement("div");wrap.className="pk-wrap";wrap.hidden=true;host.appendChild(wrap);
 let stack=[],capture=null,rep=null;
 const top=()=>stack[stack.length-1]||null;
 const items=s=>(typeof s.items==="function"?s.items():s.items)||[];
 const usable=it=>!(it.off&&it.off());
 function render(){const s=top();if(!s){wrap.hidden=true;wrap.innerHTML="";return}wrap.hidden=false;wrap.classList.toggle("pk-clear",!!s.clear);
  const L=items(s);if(s.idx==null||s.idx>=L.length)s.idx=Math.max(0,L.findIndex(usable));
  const val=it=>{const v=typeof it.value==="function"?it.value():it.value;return v==null?"":(it.left||it.right)?`<b class="pk-ar" data-d="l">◀ </b>${esc(v)}<b class="pk-ar" data-d="r"> ▶</b>`:esc(v)};
  wrap.innerHTML=`<div class="pk-win${L.length>10?" pk-compact":""}${s.cls?" "+esc(s.cls):""}" role="dialog" aria-label="${esc(s.title||"Menu")}">${s.hero||""}${s.title?`<h2>${esc(s.title)}</h2>`:""}${s.sub?`<p class="pk-sub">${typeof s.sub==="function"?s.sub():s.sub}</p>`:""}${s.body?`<div class="pk-body">${typeof s.body==="function"?s.body():s.body}</div>`:""}
  <ul class="pk-list">${L.map((it,i)=>`<li class="pk-row${i===s.idx?" on":""}${usable(it)?"":" off"}${capture&&capture.i===i?" pk-wait":""}" data-pk="${i}"><span>${esc(typeof it.label==="function"?it.label():it.label)}${it.hint?`<small>${esc(typeof it.hint==="function"?it.hint():it.hint)}</small>`:""}</span><i>${capture&&capture.i===i?"PRESS A BUTTON":val(it)}</i></li>`).join("")}</ul>
  <p class="pk-tip">${(()=>{const it=L[s.idx];return it&&it.hint?esc(typeof it.hint==="function"?it.hint():it.hint):""})()}</p><div class="pk-foot"><span class="pk-ok"><kbd>${esc(padLabel("Escape"))}</kbd>OK</span>${stack.length>1||s.back?`<span class="pk-back"><kbd>${esc(padLabel("Space"))}</kbd>BACK</span>`:""}</div></div>`;
  }
 // menus never change size while you move through them: on first show, render every option (and every s.variants state) once,
 // lock the box to the biggest, and only ever grow after that
 function lockSize(s){const win=wrap.querySelector(".pk-win");if(!win)return;const meas=()=>{const w=wrap.querySelector(".pk-win");if(!w)return[0,0];w.style.minWidth="";w.style.minHeight="";const r=w.getBoundingClientRect();return[r.width,r.height]};
  if(!s._lock){let W=0,H=0;const L=items(s),keep=s.idx,vk=s.variant!=null?s.variant():null;const take=()=>{const[w,h]=meas();W=Math.max(W,w);H=Math.max(H,h)};
   if(L.length<=24)for(let i=0;i<L.length;i++){if(!usable(L[i]))continue;s.idx=i;render();take()}
   if(s.variants&&s.setVariant){for(let v=0;v<s.variants;v++){s.setVariant(v);render();take()}s.setVariant(vk)}
   s.idx=keep;render();take();s._lock={w:W,h:H}}
  const w=wrap.querySelector(".pk-win");w.style.minWidth=Math.min(s._lock.w,innerWidth*.96)+"px";w.style.minHeight=Math.min(s._lock.h,innerHeight*.94)+"px";
  const r=w.getBoundingClientRect();if(r.width>s._lock.w+.5||r.height>s._lock.h+.5){s._lock={w:Math.max(r.width,s._lock.w),h:Math.max(r.height,s._lock.h)};}}
 function paint(){const s=top();render();if(s&&!wrap.hidden){try{lockSize(s)}catch{}wrap.querySelector(".pk-row.on")?.scrollIntoView?.({block:"nearest"});if(s.after)try{s.after()}catch(e){console.error(e)}}}
 addEventListener("resize",()=>{for(const s of stack)delete s._lock;if(top())paint()});
 wrap.addEventListener("click",e=>{const r=e.target.closest("[data-pk]");if(!r||capture)return;const s=top(),i=+r.dataset.pk,it=items(s)[i];if(!it||!usable(it))return;s.idx=i;
  const ar=e.target.closest(".pk-ar"),af=ar&&(ar.dataset.d==="l"?it.left:it.right);if(af){sfx("move");af();paint();return}
  if(it.act){sfx("ok");it.act()}else if(it.right){sfx("move");it.right()}paint()});
 function move(d){const s=top(),L=items(s);if(!L.length)return;let i=s.idx;for(let n=0;n<L.length;n++){i=(i+d+L.length)%L.length;if(usable(L[i]))break}if(i!==s.idx){s.idx=i;sfx("move");paint()}}
 function back(){const s=top();if(!s)return;if(s.back){if(s.back()!==false)sfx("back");paint();return}if(stack.length>1){stack.pop();sfx("back");paint()}}
 function stopRep(){clearTimeout(rep?.t);clearInterval(rep?.iv);rep=null}
 function onDir(d,pad){const s=top(),it=items(s)[s.idx];if(d==="up")move(-1);else if(d==="down")move(1);else if(it&&usable(it)){const f=d==="left"?it.left:it.right;if(f){f();sfx("move");paint()}}
  if(pad&&(d==="up"||d==="down")){stopRep();rep={code:d,t:setTimeout(()=>{rep.iv=setInterval(()=>onDir(d,false),110)},380)}}}
 // returns true when the event was consumed (call from the game's keydown AND keyup listeners)
 function handleKey(e){if(!top())return false;const pad=isPad(e),down=e.type==="keydown";
  if(!down){if(rep&&(DIRS[e.code]||KB_DIRS[e.code])===rep.code)stopRep();return true}
  if(capture){if(e.repeat)return true;if(!pad&&(e.code==="Escape"||e.code==="Backspace")){capture=null;sfx("back");paint()}else if(capture.keys?(!pad&&!capture.reserved.has(e.code)&&!KB_DIRS[e.code]):(pad&&!DIRS[e.code])){const c=capture;capture=null;c.done(e.code);sfx("ok");paint()}return true}
  if(e.repeat&&!(KB_DIRS[e.code]))return true;
  const d=pad?DIRS[e.code]:KB_DIRS[e.code];if(d){onDir(d,pad);return true}
  const s=top(),it=items(s)[s.idx];
  const ok=pad?(e.code==="Escape"||e.code==="Enter"):(e.code==="Enter"||e.code==="Space"),bk=pad?e.code==="Space":(e.code==="Escape"||e.code==="Backspace");
  if(ok){if(it&&usable(it)){if(it.act){sfx("ok");it.act()}else if(it.right){sfx("move");it.right()}paint()}return true}
  if(bk){back();return true}
  if(e.code==="KeyP"){if(s.start)s.start();else if(it&&usable(it)&&it.act){sfx("ok");it.act()}paint();return true}
  return true}
 return{wrap,handleKey,paint,top,
  isOpen:()=>stack.length>0,
  open(s){stopRep();capture=null;stack=[{...s}];paint()},
  push(s){stopRep();stack.push({...s});paint()},
  pop(){stack.pop();paint()},
  close(){stopRep();capture=null;stack=[];paint()},
  // remap: ask for the next pad button for row i of the top screen
  // opts.keys: also accept keyboard keys (not opts.reserved); Escape / Backspace cancel
  capture(i,done,opts={}){capture={i,done,keys:!!opts.keys,reserved:opts.reserved||new Set()};paint()},
  capturing:()=>!!capture}}

// standard CONTROLS screen for a bindings object
export function controlsScreen(binds,{title="CONTROLS",sub="PICK AN ACTION, THEN PRESS A PAD BUTTON",menu,extra=[]}={}){
 return{title,sub,items:()=>[...binds.actions.map((a,i)=>({label:a.label,hint:a.hint,value:()=>padLabel(binds.get(a.id)),off:a.fixed?()=>true:null,act:a.fixed?null:()=>menu.capture(i,code=>{binds.set(a.id,code)})})),
  ...extra,{label:"RESET TO DEFAULTS",act:()=>binds.reset()},{label:"BACK",act:()=>menu.pop()}]}}
