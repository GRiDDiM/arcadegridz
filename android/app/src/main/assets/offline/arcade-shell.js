/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
// ArcadeGridz ARCADE SHELL: one shared "fully ready" layer for small canvas games (mobile/tablet, potato/app,
// controller, keyboard, console menus, neon). The game keeps its own engine + renderer and plugs in:
//   update(dt, mode)  mode: "attract" (title / idle demo) | "play" | "auto" (IDLE MODE autopilot) | "over"
//   draw(ctx)         render one frame
//   newRun()          reset for a fresh run        attract()  reset the title-screen demo
//   action(id, down)  a bound action fired during play (keyboard, controller or touch HUD button)
// and calls shell.gameOver({lines, isBest, title}) when a run ends.
// Device-aware: touch devices get on-screen buttons + touch wording and never see keyboard hints.
import{isPad,padDir,padLabel,createBindings,createMenu,controlsScreen}from"/potato-kit.js?v=1104-pk3";
export const FONT_DISPLAY='"AgZenDots","Bahnschrift","Arial Black",sans-serif';
export const FONT_UI='"AgChakra","Bahnschrift SemiCondensed","Bahnschrift","Segoe UI",sans-serif';
let fontsOn=false;
function loadFonts(){if(fontsOn)return;fontsOn=true;try{for(const[n,u]of[["AgZenDots","/2disoshift/fonts/ZenDots-Regular.woff"],["AgChakra","/2disoshift/fonts/ChakraPetch-Bold.woff"]]){const f=new FontFace(n,`url(${u})`);f.load().then(x=>document.fonts.add(x)).catch(()=>{})}}catch{}}
const KEY_NAMES={Space:"SPACE",ArrowUp:"↑",ArrowDown:"↓",ArrowLeft:"←",ArrowRight:"→",Enter:"ENTER",ShiftLeft:"L-SHIFT",ShiftRight:"R-SHIFT",ControlLeft:"L-CTRL",ControlRight:"R-CTRL",Backquote:"`",Comma:",",Period:".",Slash:"/"};
export const keyLabel=c=>!c?"—":KEY_NAMES[c]||(c.startsWith("Key")?c.slice(3):c.startsWith("Digit")?c.slice(5):c.toUpperCase());
const RESERVED=new Set(["Escape","KeyP","Enter","NumpadEnter","Tab","Backspace","F1","F5","F11","F12","MetaLeft","MetaRight"]);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Math.round(n).toLocaleString("en-US");
const CSS=`.as-shell{position:relative;width:100%;height:100%;min-height:0;background:#030108;overflow:hidden;font-family:${FONT_UI}}
.as-stage{position:absolute;top:0;left:50%;transform-origin:top center;background:#030108;overflow:hidden;box-shadow:0 0 0 1px #45145f,0 0 42px #000}
.as-stage canvas{display:block;image-rendering:pixelated;touch-action:none;outline:none}
.as-logo{position:absolute;left:0;right:0;top:5%;z-index:21;text-align:center;pointer-events:none;font:400 108px/1 ${FONT_DISPLAY};letter-spacing:.04em;color:#fff}
.as-logo b{display:block;font-weight:400;color:var(--as-a);text-shadow:0 0 10px var(--as-a),0 0 34px var(--as-a),4px 6px 0 #05040a}
.as-logo i{display:block;font-style:normal;color:var(--as-b);text-shadow:0 0 10px var(--as-b),0 0 34px var(--as-b),4px 6px 0 #05040a;margin-top:-6px}
.as-logo small{display:block;margin-top:10px;font:700 22px ${FONT_UI};letter-spacing:.32em;color:#ffd93a;text-shadow:0 0 10px #ffd93a99}
.as-copy{position:absolute;left:0;right:0;bottom:2.2%;z-index:21;text-align:center;pointer-events:none;font:700 17px ${FONT_UI};letter-spacing:.22em;color:#fff;opacity:.72;text-shadow:0 2px 0 #05040a}
.as-logo[hidden]+.as-copy{display:none}
.as-logo{transition:opacity .18s}.as-logo.as-sub{opacity:0}
.as-logo[hidden],.as-intro[hidden],.as-hud[hidden],.as-idle[hidden],.as-rot[hidden]{display:none}
.as-shell .pk-wrap{align-items:end;padding-bottom:5%;font-family:${FONT_UI}}
.as-shell .pk-wrap.as-center{align-items:center;padding-bottom:0}
.as-shell .pk-win{background:linear-gradient(160deg,rgba(26,10,58,.94),rgba(9,5,26,.95));border:2px solid var(--as-a);border-radius:16px;box-shadow:0 0 0 1px #ffffff22 inset,0 0 30px color-mix(in srgb,var(--as-a) 45%,transparent),0 0 70px color-mix(in srgb,var(--as-b) 25%,transparent);min-width:560px}
.as-shell .pk-win h2{font:400 40px/1.1 ${FONT_DISPLAY};color:#fff;text-shadow:0 0 12px var(--as-b),0 0 2px #fff}
.as-shell .pk-row{font-family:${FONT_UI};letter-spacing:.08em}
.as-shell .pk-row.on{background:linear-gradient(90deg,color-mix(in srgb,var(--as-b) 30%,transparent),color-mix(in srgb,var(--as-a) 18%,transparent));color:#fff;text-shadow:0 0 8px var(--as-a)}
.as-shell .pk-row.on::before{background:var(--as-a)}
.as-shell .pk-sub{color:var(--as-a)}
.as-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:2px 0 4px}.as-stats div{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:4px 6px;text-align:center;min-width:0}.as-stats small{display:block;font-size:11px;letter-spacing:.12em;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.as-stats b{display:block;font-size:20px;line-height:1.15;color:#ffd93a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.as-stats+.as-best{margin:4px 0;font-size:22px}.as-stats~.as-dim{margin:2px 0;font-size:13px}
.as-tab{width:100%;border-collapse:collapse;font-size:22px}.as-tab td{padding:4px 6px}.as-tab td:last-child{text-align:right;color:#ffd93a}
.as-help{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;font-size:19px;line-height:1.35}.as-help b{color:var(--as-a);white-space:nowrap;letter-spacing:.08em}
.as-best{color:#ffd93a;text-align:center;font:400 26px ${FONT_DISPLAY};text-shadow:0 0 12px #ffd93a}
.as-dim{color:#9aa6c8;font-size:15px;text-align:center}
.as-intro{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:#030108;text-align:center;cursor:pointer}
.as-intro .as-pre{font:400 64px ${FONT_DISPLAY};color:#5ee7ff;text-shadow:0 0 14px #5ee7ff,0 0 40px #5ee7ff;animation:as-in .5s ease-out both}
.as-intro .as-pre small{display:block;font:700 24px ${FONT_UI};letter-spacing:.5em;color:#ff6fb5;text-shadow:0 0 12px #ff6fb5;margin-top:8px}
.as-intro .as-slam{font:400 140px/1 ${FONT_DISPLAY};animation:as-slam .55s cubic-bezier(.2,1.6,.4,1) both}
.as-intro .as-slam b{display:block;font-weight:400;color:var(--as-a);text-shadow:0 0 14px var(--as-a),0 0 50px var(--as-a)}
.as-intro .as-slam i{display:block;font-style:normal;color:var(--as-b);text-shadow:0 0 14px var(--as-b),0 0 50px var(--as-b)}
.as-intro .as-skip{position:absolute;bottom:26px;left:0;right:0;font:700 18px ${FONT_UI};letter-spacing:.3em;color:#6d6488}
@keyframes as-in{from{opacity:0;transform:scale(.8)}}@keyframes as-slam{from{opacity:0;transform:scale(3)}}
.as-idle{position:absolute;left:0;right:0;bottom:8%;z-index:21;text-align:center;font:400 34px ${FONT_DISPLAY};color:#ffd93a;text-shadow:0 0 14px #ffd93a;animation:as-blink 1.2s steps(2) infinite;pointer-events:none}
@keyframes as-blink{50%{opacity:.25}}
.as-banner{position:absolute;left:0;right:0;top:34%;z-index:15;text-align:center;pointer-events:none}
.as-banner b{display:block;font:400 64px ${FONT_DISPLAY};color:#fff;text-shadow:0 0 14px var(--as-b),0 0 40px var(--as-b)}
.as-banner span{display:block;font:700 24px ${FONT_UI};letter-spacing:.3em;color:var(--as-a);text-shadow:0 0 10px var(--as-a)}
.as-banner.on{animation:as-ban 2s ease-out both}@keyframes as-ban{0%{opacity:0;transform:scale(1.6)}12%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}
.as-hud{position:absolute;inset:0;z-index:12;pointer-events:none}
.as-hud button{pointer-events:auto;position:absolute;display:grid;place-items:center;border-radius:50%;border:3px solid var(--as-a);background:rgba(10,4,24,.55);color:#fff;font:400 22px ${FONT_DISPLAY};letter-spacing:.04em;box-shadow:0 0 18px color-mix(in srgb,var(--as-a) 60%,transparent);touch-action:none;user-select:none;-webkit-user-select:none}
.as-hud button.on,.as-hud button:active{background:color-mix(in srgb,var(--as-a) 45%,rgba(10,4,24,.6))}
.as-hud button small{display:block;font:700 13px ${FONT_UI};letter-spacing:.12em;color:var(--as-a)}
.as-hud .as-pause{top:18px;right:18px;width:78px;height:78px;border-color:#ffffff99;font-size:26px}
.as-rot{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(3,1,8,.92);color:#fff;text-align:center;font:400 26px ${FONT_DISPLAY}}
.as-rot p{margin:0 0 18px;text-shadow:0 0 12px #5ee7ff}.as-rot button{font:700 18px ${FONT_UI};letter-spacing:.2em;padding:14px 22px;border-radius:12px;border:2px solid #5ee7ff;background:#0c0923;color:#fff}
.as-shell.as-dev-touch .pk-foot{display:none}
body.as-touch .as-shell{position:fixed;inset:0;z-index:2147482000;width:100vw;height:100vh;height:100dvh}`;
let cssOn=false;
const potato=()=>document.documentElement.classList.contains("agbm-on")||document.documentElement.classList.contains("ag-winapp");
const touchNow=()=>!!matchMedia?.("(pointer: coarse) and (hover: none)").matches;
/**
 * cfg: {id, key, W, H, title, logo:[top,bottom], tag, colors:{a,b}, audio, howTo(dev)->[[label,text]], bestText()->str,
 *       kbActions:[{id,label,def}], padActions:[{id,label,def}], touch:[{id,label,sub?,x,y,size?,hold?}],
 *       update, draw, newRun, attract, action, onExit, control?, publish?(state), statusLine?()}
 */
export function createShell(root,cfg){
 loadFonts();if(!cssOn){const s=document.createElement("style");s.textContent=CSS;document.head.appendChild(s);cssOn=true}
 const T=cfg.theme;if(T&&!document.getElementById("as-theme-"+T.id)){const st=document.createElement("style");st.id="as-theme-"+T.id;st.textContent=T.css||"";document.head.appendChild(st);
  if(T.fonts){const l=document.createElement("link");l.rel="stylesheet";l.href=T.fonts;document.head.appendChild(l)}}
 const W=cfg.W,H=cfg.H,store={get(k,d){try{const v=localStorage.getItem(cfg.key+"."+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem(cfg.key+"."+k,JSON.stringify(v))}catch{}}};
 root.innerHTML=`<section class="as-shell${T?" as-t-"+T.id:""}" style="--as-a:${cfg.colors.a};--as-b:${cfg.colors.b}"><div class="as-stage" style="width:${W}px;height:${H}px">
  <canvas width="${W}" height="${H}" tabindex="0" aria-label="${esc(cfg.title)}" style="width:${W}px;height:${H}px"></canvas>
  <div class="as-banner" hidden></div><div class="as-hud" hidden></div>
  <div class="as-logo" hidden><b>${esc(cfg.logo[0])}</b><i>${esc(cfg.logo[1]||"")}</i><small>${esc(cfg.tag||"")}</small>${T?.decor||""}</div>
  <div class="as-copy">© ${esc(String(cfg.year||2026))} BDC · ARCADEGRIDZ · GRiDDiM · ALL RIGHTS RESERVED</div>
  <div class="as-idle" hidden></div>
  <div class="as-intro"><div class="as-pre">${esc(cfg.pre?.[0]||"ARCADEGRIDZ")}<small>${esc(cfg.pre?.[1]||"PRESENTS")}</small></div><div class="as-skip"></div></div></div>
  <div class="as-rot" hidden><div><p>TURN YOUR PHONE SIDEWAYS</p><button type="button">PLAY ANYWAY</button></div></div></section>`;
 const shellEl=root.querySelector(".as-shell"),stage=root.querySelector(".as-stage"),canvas=root.querySelector("canvas"),ctx=canvas.getContext("2d"),
  bannerEl=root.querySelector(".as-banner"),hudEl=root.querySelector(".as-hud"),logoEl=root.querySelector(".as-logo"),idleEl=root.querySelector(".as-idle"),introEl=root.querySelector(".as-intro"),rotEl=root.querySelector(".as-rot");
 ctx.imageSmoothingEnabled=false;
 const audio=cfg.audio;
 let subObs=null;queueMicrotask(()=>{try{subObs=new MutationObserver(()=>{logoEl.classList.toggle("as-sub",!!menu?.top?.()?.title)});subObs.observe(menu.wrap,{childList:true,subtree:true})}catch{}});
 const opt=Object.assign({sound:true,shake:true,idle:true},store.get("shell.options",{}));
 const saveOpt=()=>store.set("shell.options",opt);
 let scene="intro",paused=false,focusPaused=false,destroyed=false,raf=0,last=performance.now(),idleT=0,idling=false,autoRun=false,assisted=false,swallow=0,introT=0,bannerTimer=0,overTimer=0;
 let touchMode=touchNow(),dev=touchMode?"touch":"kb";
 if(!opt.sound)audio.setMuted?.(true);
 // ---------- bindings ----------
 const kb=createBindings(cfg.key+".keys.v2",[...cfg.kbActions,{id:"mute",label:"SOUND ON / OFF",def:"KeyM"},{id:"pause",label:"PAUSE MENU",def:"KeyP",fixed:true,hint:"P OR ESC"}]);
 const pb=createBindings(cfg.key+".pad.v2",[...cfg.padActions,{id:"pause",label:"PAUSE MENU",def:"KeyP",fixed:true},{id:"sys",label:"SYSTEM MENU",def:"KeyM",fixed:true,hint:"HOLD SELECT + START"}]);
 const touchDef=Object.fromEntries((cfg.touch||[]).map(b=>[b.id,b]));
 /** how to show an action's control on the current device (never a keyboard key on touch screens) */
 function glyph(id){if(dev==="touch")return touchDef[id]?.label||(cfg.touchWords?.[id])||"TAP";if(dev==="pad")return padLabel(pb.get(id));return keyLabel(kb.get(id))}
 /** pick wording per device: hint({touch:"TAP", kb:"PRESS SPACE", pad:"PRESS A"}) */
 const hint=o=>o[dev]??o.kb;
 // ---------- menus ----------
 const sfx=n=>{try{audio.ui?.(n)}catch{}};
 const menu=createMenu(stage,{sfx});
 const onOff=v=>v?"ON":"OFF";
 const helpScreen=()=>({title:"HOW TO PLAY",sub:dev==="touch"?"TOUCH CONTROLS":dev==="pad"?"CONTROLLER":"KEYBOARD + MOUSE",body:()=>`<div class="as-help">${cfg.howTo(dev).map(([a,b])=>`<b>${esc(a)}</b><span>${esc(b)}</span>`).join("")}</div>`,items:[{label:"BACK",act:()=>menu.pop()}]});
 const keysScreen=()=>({title:"KEYBOARD",sub:"PICK AN ACTION, PRESS A KEY // ESC CANCELS",items:()=>[...kb.actions.map((a,i)=>({label:a.label,value:()=>a.fixed?a.hint:keyLabel(kb.get(a.id)),off:a.fixed?()=>true:null,act:a.fixed?null:()=>menu.capture(i,code=>{kb.set(a.id,code)},{keys:true,reserved:RESERVED})})),{label:"RESET TO DEFAULTS",act:()=>kb.reset()},{label:"BACK",act:()=>menu.pop()}]});
 const optionsScreen=()=>({title:"OPTIONS",items:()=>[
  {label:"SOUND",value:()=>onOff(opt.sound),act:()=>setSound(!opt.sound),left:()=>setSound(!opt.sound),right:()=>setSound(!opt.sound)},
  {label:"SCREEN SHAKE",value:()=>onOff(opt.shake),act:()=>{opt.shake=!opt.shake;saveOpt()},left:()=>{opt.shake=!opt.shake;saveOpt()},right:()=>{opt.shake=!opt.shake;saveOpt()}},
  {label:"IDLE MODE",hint:"TITLE SCREEN PLAYS ITSELF WHEN LEFT ALONE",value:()=>onOff(opt.idle),act:()=>{opt.idle=!opt.idle;saveOpt()},left:()=>{opt.idle=!opt.idle;saveOpt()},right:()=>{opt.idle=!opt.idle;saveOpt()}},
  ...(touchMode?[]:[{label:"KEYBOARD CONTROLS",act:()=>menu.push(keysScreen())}]),
  {label:"CONTROLLER",act:()=>menu.push(controlsScreen(pb,{menu,title:"CONTROLLER"}))},
  {label:"BACK",act:()=>menu.pop()}]});
 let board=null;
 async function loadBoard(){try{const r=await fetch("/api/leaderboards",{cache:"no-store"});const d=await r.json();board=(d.games?.[cfg.id]||[]).slice(0,5)}catch{board=[]}menu.paint()}
 const scoresScreen=()=>({title:"HIGH SCORES",sub:()=>cfg.bestText?.()||"",body:()=>board==null?`<p class="as-dim">LOADING THE NETWORK BOARD...</p>`:board.length?`<table class="as-tab">${board.map((s,i)=>`<tr><td>#${i+1} ${esc(s.name)}</td><td>${fmt(s.score)}</td></tr>`).join("")}</table>`:`<p class="as-dim">NO NETWORK SCORES YET. BE THE FIRST.</p>`,items:[{label:"BACK",act:()=>menu.pop()}]});
 // optional mode select: cfg.modes [{id,label,hint?,best?()}], cfg.mode() current id, cfg.setMode(id)
 const modeScreen=()=>({title:cfg.modeTitle||"PICK A MODE",idx:Math.max(0,cfg.modes.findIndex(m=>m.id===cfg.mode?.())),items:[...cfg.modes.map(m=>({label:m.label,hint:m.hint,value:()=>m.best?.()||"",act:()=>{cfg.setMode(m.id);start()}})),{label:"BACK",act:()=>menu.pop()}]});
 function confirm(title,yes){menu.push({title,sub:"ARE YOU SURE?",idx:1,items:[{label:"YES",act:yes},{label:"NO",act:()=>menu.pop()}]})}
 const titleScreen=()=>({items:[
  {label:"PLAY",act:()=>cfg.modes?menu.push(modeScreen()):start()},{label:"HOW TO PLAY",act:()=>menu.push(helpScreen())},
  {label:"HIGH SCORES",act:()=>{board=null;menu.push(scoresScreen());loadBoard()}},
  ...(cfg.titleExtra||[]).map(x=>({label:x.label,act:()=>menu.push(x.screen(menu))})),
  {label:"OPTIONS",act:()=>menu.push(optionsScreen())},
  {label:"EXIT GAME",act:()=>confirm(`EXIT ${cfg.title}?`,exitGame)}],back:()=>false});
 const pauseScreen=()=>({title:"PAUSED",sub:()=>`${cfg.statusLine?.()||cfg.title}${assisted?" // ASSISTED":""}`,back:()=>{resume();return true},start:()=>resume(),items:[
  {label:"RESUME",act:()=>resume()},
  {label:"RESTART",act:()=>confirm("RESTART THIS RUN?",()=>start())},
  {label:"IDLE MODE",hint:"THE GAME PLAYS ITSELF // RUN COUNTS AS ASSISTED",value:()=>onOff(autoRun),act:()=>setAuto(!autoRun),left:()=>setAuto(!autoRun),right:()=>setAuto(!autoRun)},
  {label:"HOW TO PLAY",act:()=>menu.push(helpScreen())},{label:"OPTIONS",act:()=>menu.push(optionsScreen())},
  {label:"QUIT TO TITLE",act:()=>confirm("QUIT THIS RUN?",()=>showTitle())},
  {label:"EXIT GAME",act:()=>confirm(`EXIT ${cfg.title}?`,exitGame)}]});
 function setSound(on){opt.sound=!!on;saveOpt();audio.setMuted?.(!opt.sound);if(opt.sound&&scene!=="intro"&&!paused)audio.music?.(true);menu.paint();publish()}
 function setAuto(on){autoRun=!!on;if(on&&scene==="play")assisted=true;if(scene==="play")banner(on?"IDLE MODE ON":"IDLE MODE OFF",on?"RUN MARKED ASSISTED":"YOUR TURN");menu.paint();syncHud();publish()}
 // ---------- scenes ----------
 function showTitle(){clearTimeout(overTimer);scene="title";paused=false;idling=false;idleT=0;autoRun=false;assisted=false;cfg.attract();audio.song?.("menu");audio.music?.(true);
  logoEl.hidden=false;menu.open(titleScreen());menu.wrap.classList.remove("as-center");syncHud();publish()}
 function start(){audio.unlock?.();clearTimeout(overTimer);menu.close();logoEl.hidden=true;idleEl.hidden=true;scene="play";paused=false;idling=false;assisted=autoRun;cfg.newRun();audio.song?.(cfg.song?.()||"play");audio.music?.(true);syncHud();publish();canvas.focus?.({preventScroll:true})}
 function openPause(){if(scene!=="play"||menu.isOpen())return;paused=true;cfg.action?.("*release",false);audio.music?.(false);menu.open(pauseScreen());menu.wrap.classList.add("as-center");syncHud();publish()}
 function resume(){focusPaused=false;audio.resume?.();menu.close();paused=false;last=performance.now();if(scene==="play")audio.music?.(true);syncHud();publish()}
 function exitGame(){shutdown();cfg.onExit?.()}
 /** called by the game when the run is over */
 function gameOver({lines=[],isBest=false,title=["GAME","OVER"],delay=1300}={}){if(scene!=="play")return;scene="over";syncHud();audio.music?.(false);publish();
  overTimer=setTimeout(()=>{if(destroyed)return;menu.open({title:`${title[0]} ${title[1]}`,sub:`${cfg.title} // RUN COMPLETE${assisted?" // ASSISTED":""}`,
   body:`${lines.length>4?`<div class="as-stats">${lines.map(([a,b])=>`<div><small>${esc(a)}</small><b>${esc(b)}</b></div>`).join("")}</div>`:`<table class="as-tab">${lines.map(([a,b])=>`<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</table>`}${isBest&&!assisted?`<p class="as-best">★ NEW BEST ★</p>`:""}<p class="as-dim">${assisted?"Assisted runs don't post to the boards.":"Signed-in scores post to the ArcadeGridz board as UNVERIFIED."}</p>`,
   back:()=>{showTitle();return true},items:[{label:"PLAY AGAIN",act:()=>start()},{label:"HIGH SCORES",act:()=>{board=null;menu.push(scoresScreen());loadBoard()}},{label:"TITLE SCREEN",act:()=>showTitle()},{label:"EXIT GAME",act:()=>confirm(`EXIT ${cfg.title}?`,exitGame)}]});
   menu.wrap.classList.add("as-center");syncHud();publish()},delay)}
 function banner(text,sub=""){bannerEl.hidden=false;bannerEl.innerHTML=`<b>${esc(text)}</b>${sub?`<span>${esc(sub)}</span>`:""}`;bannerEl.classList.remove("on");void bannerEl.offsetWidth;bannerEl.classList.add("on");clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>{bannerEl.hidden=true},2000)}
 // ---------- intro ----------
 const skipEl=introEl.querySelector(".as-skip");
 function introStep(dt){introT+=dt;if(introT>1.7&&!introEl.dataset.slam){introEl.dataset.slam="1";introEl.innerHTML=`<div class="as-slam"><b>${esc(cfg.logo[0])}</b><i>${esc(cfg.logo[1]||"")}</i></div><div class="as-skip">${esc(hint({touch:"TAP TO START",kb:"PRESS ANY KEY",pad:"PRESS ANY BUTTON"}))}</div>`;audio.song?.("menu");audio.music?.(true);try{audio.ui?.("ok")}catch{}}
  if(introT>4.2)endIntro()}
 function endIntro(){if(scene!=="intro")return;introEl.hidden=true;swallow=performance.now();showTitle()}
 skipEl.textContent=hint({touch:"TAP TO SKIP",kb:"PRESS ANY KEY",pad:"PRESS ANY BUTTON"});
 // ---------- input ----------
 function noteDev(d){if(d!==dev){dev=d;menu.paint();syncHud()}idleT=0}
 const onKey=e=>{if(e.target.closest?.("input,textarea,select"))return;const down=e.type==="keydown",pad=isPad(e);
  if(down)noteDev(pad?"pad":"kb");if(down)audio.unlock?.();
  if(scene==="intro"){if(down&&!e.repeat){if(introT<1.7)introT=1.7;else endIntro()}e.preventDefault();return}
  if(idling){if(down&&!e.repeat)wake();e.preventDefault();return}
  if(menu.isOpen()){if(performance.now()-swallow<180){e.preventDefault();return}if(menu.handleKey(e))e.preventDefault();return}
  if(scene!=="play"){e.preventDefault();return}
  let act=null;
  if(pad){if(e.code==="KeyP")act="pause";else{const d=padDir(e);act=d?("dir:"+d):pb.actionFor(e.code)}}
  else if(e.code==="Escape"||e.code==="KeyP")act="pause";else act=kb.actionFor(e.code)||cfg.kbFallback?.[e.code]||null;
  if(!act)return;e.preventDefault();
  if(act==="pause"){if(down&&!e.repeat)openPause();return}
  if(act==="mute"){if(down&&!e.repeat)setSound(!opt.sound);return}
  if(paused||autoRun)return;
  if(down&&e.repeat&&!cfg.repeatOk?.has?.(act))return;
  cfg.action(act,down,pad?"pad":"kb")};
 addEventListener("keydown",onKey);addEventListener("keyup",onKey);
 shellEl.addEventListener("pointerdown",e=>{audio.unlock?.();if(e.pointerType!=="mouse"){if(!touchMode){touchMode=true;mobileSync()}noteDev("touch")}else noteDev("kb");
  if(scene==="intro"){if(introT<1.7)introT=1.7;else endIntro();e.preventDefault();e.stopPropagation();return}
  if(idling){wake();e.preventDefault();e.stopPropagation()}},true);
 /** true when canvas taps / clicks should reach the game */
 const canPlay=()=>scene==="play"&&!paused&&!menu.isOpen()&&!autoRun;
 // touch HUD
 function buildHud(){hudEl.innerHTML=`<button class="as-pause" data-as="pause" aria-label="Pause">❚❚</button>`+(cfg.touch||[]).map(b=>`<button data-as="${b.id}" style="left:${b.x}px;top:${b.y}px;width:${b.size||150}px;height:${b.size||150}px">${esc(b.label)}${b.sub?`<small>${esc(b.sub)}</small>`:""}</button>`).join("");
  hudEl.querySelectorAll("button").forEach(btn=>{const id=btn.dataset.as;
   const dn=e=>{e.preventDefault();e.stopPropagation();btn.setPointerCapture?.(e.pointerId);audio.unlock?.();noteDev("touch");if(id==="pause"){openPause();return}if(!canPlay())return;btn.classList.add("on");cfg.action(id,true,"touch")};
   const up=e=>{e.preventDefault?.();if(id==="pause")return;if(btn.classList.contains("on")){btn.classList.remove("on");cfg.action(id,false,"touch")}};
   btn.addEventListener("pointerdown",dn);btn.addEventListener("pointerup",up);btn.addEventListener("pointercancel",up);btn.addEventListener("lostpointercapture",up)})}
 buildHud();
 function syncHud(){hudEl.hidden=!(dev==="touch"&&scene==="play"&&!menu.isOpen()&&!idling);shellEl.classList.toggle("as-dev-touch",dev==="touch");idleEl.textContent=hint({touch:"TAP TO PLAY",kb:"PRESS ANY KEY",pad:"PRESS ANY BUTTON"})}
 // ---------- phones / tablets ----------
 const home=document.createComment("as-shell");let rotOk=false,fsTried=false;
 const smallNow=()=>Math.min(innerWidth,innerHeight)<=620;
 function mobileSync(){const t=touchMode||touchNow();document.body.classList.toggle("as-touch",t&&!potato());
  if(t&&!potato()&&shellEl.parentElement!==document.body&&!document.body.classList.contains("ag-play-host")){shellEl.before(home);document.body.appendChild(shellEl)}else if((!t||potato())&&home.parentNode)home.replaceWith(shellEl);
  rotEl.hidden=!(t&&smallNow()&&innerHeight>innerWidth&&!rotOk&&!potato());fit()}
 rotEl.querySelector("button").addEventListener("click",()=>{rotOk=true;mobileSync()});
 shellEl.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"||fsTried||potato()||!document.body.classList.contains("as-touch"))return;fsTried=true;if(navigator.standalone||matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches)return;try{const de=document.documentElement;const p=de.requestFullscreen?de.requestFullscreen({navigationUI:"hide"}):de.webkitRequestFullscreen?.();p?.then?.(()=>screen.orientation?.lock?.("landscape").catch(()=>{})).catch(()=>{})}catch{}},true);
 function fit(){const host=stage.parentElement;if(!host)return;
  if(potato()||document.body.classList.contains("as-touch")){const w=host.clientWidth||innerWidth,h=host.clientHeight||innerHeight,s=Math.min(w/W,h/H);stage.style.transform=`translateX(-50%) scale(${s})`;stage.style.top=`${Math.max(0,(h-H*s)/2)}px`;if(!document.body.classList.contains("as-touch"))host.style.height="100%";return}
  stage.style.top="0px";const avail=Math.max(240,innerHeight-150),s=Math.min(host.clientWidth/W,avail/H);stage.style.transform=`translateX(-50%) scale(${s})`;host.style.height=`${H*s}px`}
 // ---------- idle ----------
 function enterIdle(){menu.close();logoEl.hidden=false;idling=true;idleEl.hidden=false;syncHud()}
 function wake(){swallow=performance.now();idling=false;idleT=0;idleEl.hidden=true;if(scene==="title"){menu.open(titleScreen());menu.wrap.classList.remove("as-center")}syncHud()}
 // ---------- loop ----------
 function publish(){cfg.publish?.({scene,paused:paused||focusPaused,menu:scene!=="play",muted:!opt.sound,assisted,auto:autoRun})}
 function frame(now){if(destroyed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;
  if(scene==="intro"){if(!focusPaused)introStep(dt);cfg.update(dt,"attract");cfg.draw(ctx);return}
  if(scene==="title"&&!idling&&opt.idle&&menu.isOpen()&&menu.top()?.items&&!menu.top()?.title&&!menu.capturing()){idleT+=dt;if(idleT>25)enterIdle()}
  if(!paused&&!focusPaused)cfg.update(dt,scene==="play"?(autoRun?"auto":"play"):scene==="over"?"over":"attract");
  cfg.draw(ctx)}
 const onVis=()=>{if(document.hidden)openPause()};document.addEventListener("visibilitychange",onVis);
 const onResize=()=>mobileSync();addEventListener("resize",onResize);const ro=new ResizeObserver(()=>fit());ro.observe(shellEl);
 function shutdown(){if(destroyed)return;destroyed=true;cancelAnimationFrame(raf);menu.close();clearTimeout(bannerTimer);clearTimeout(overTimer);removeEventListener("keydown",onKey);removeEventListener("keyup",onKey);removeEventListener("resize",onResize);document.removeEventListener("visibilitychange",onVis);ro.disconnect();
  try{audio.close?.()}catch{}document.body.classList.remove("as-touch");if(shellEl.parentElement===document.body)shellEl.remove();if(home.parentNode)home.remove();try{if(document.fullscreenElement)document.exitFullscreen?.().catch?.(()=>{})}catch{}
  cfg.onShutdown?.()}
 mobileSync();raf=requestAnimationFrame(frame);
 const shell={canvas,ctx,stage,W,H,opt,store,banner,glyph,hint,gameOver,canPlay,start,showTitle,openPause,
  /** px the game should keep clear on the right edge of its top HUD (touch pause button) */
  get hudInset(){return dev==="touch"?110:0},
  get scene(){return scene},get dev(){return dev},get assisted(){return assisted},get auto(){return autoRun},get paused(){return paused||focusPaused},
  /** the object the game's mount() returns to ArcadeGridz */
  contract(extra={}){return{ownsFocusPause:true,destroy:shutdown,
   pauseForFocus(){if(destroyed)return;cfg.action?.("*release",false);if(scene==="play")openPause();focusPaused=true;audio.music?.(false);audio.suspend?.();publish()},
   resumeFromFocus(){if(destroyed)return;focusPaused=false;last=performance.now();audio.resume?.();if(scene==="title")audio.music?.(true);publish()},
   control(action){if(action==="pause"){if(scene==="play"){menu.isOpen()?resume():openPause()}}else if(action==="audio"||action==="sound")setSound(!opt.sound);else if(action==="menu")showTitle();else if(action==="idle")setAuto(!autoRun);else if(action==="restart"||action==="start")start();else cfg.control?.(action)},
   ...extra,_debug:{...(extra._debug||{}),shell,scene:()=>scene,menu,start,showTitle,setAuto}}}};
 return shell}
