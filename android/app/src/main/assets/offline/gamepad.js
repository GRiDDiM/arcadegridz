/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
/* ArcadeGridz global controller support: maps a standard gamepad onto the keyboard keys games already use.
   Settings come from the Griddim Network account (Network Settings > CONTROLLER), cached locally for guests/offline. */
(()=>{
  "use strict";
  const DEFAULTS={enabled:true,glyphs:"auto",deadzone:0.25,swapAB:false,vibration:true};
  const CACHE_KEY="ag.controller.settings";
  const NATIVE_PAD_VIEWS=new Set(["pixel-sickness"]); // games with their own gamepad code
  const KEYS={ArrowUp:"ArrowUp",ArrowDown:"ArrowDown",ArrowLeft:"ArrowLeft",ArrowRight:"ArrowRight",Space:" ",Escape:"Escape",KeyZ:"z",KeyX:"x",ShiftLeft:"Shift",KeyE:"e",Tab:"Tab",Enter:"Enter",KeyP:"p",KeyM:"m"};
  // standard mapping index -> key code
  const BUTTONS={0:"Space",1:"Escape",2:"KeyZ",3:"KeyX",4:"ShiftLeft",5:"KeyE",6:"Tab",7:"Enter",8:"KeyM",9:"KeyP",12:"ArrowUp",13:"ArrowDown",14:"ArrowLeft",15:"ArrowRight"};
  let settings=load();let view="browse";let comboT=0,comboFired=false;const held=new Map();let raf=0;let latchNext=false;const latched=new Set();

  function load(){try{return Object.assign({},DEFAULTS,JSON.parse(localStorage.getItem(CACHE_KEY)||"{}"))}catch{return{...DEFAULTS}}}
  function adopt(c){if(!c||typeof c!=="object")return;settings=Object.assign({},DEFAULTS,c);try{localStorage.setItem(CACHE_KEY,JSON.stringify(settings))}catch{}if(!settings.enabled)releaseAll()}
  adopt(window.GriddimNetworkSettings?.getCurrent?.()?.controller||settings);
  addEventListener("griddim:network-settings",e=>adopt(e.detail?.controller));
  addEventListener("arcadegridz:view",e=>{const v=e.detail?.view;if(v&&v!==view){releaseAll();view=v;latchNext=true}});

  function typing(){const a=document.activeElement;return !!a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))}
  function fire(type,code){const target=document.activeElement&&document.activeElement!==document.documentElement?document.activeElement:document.body;
    target.dispatchEvent(new KeyboardEvent(type,{key:KEYS[code]||code,code,bubbles:true,cancelable:true,shiftKey:code==="ShiftLeft"&&type==="keydown"}))}
  function set(code,on){const was=held.get(code)||false;if(on===was)return;held.set(code,on);fire(on?"keydown":"keyup",code)}
  function releaseAll(){for(const [code,on] of held)if(on)fire("keyup",code);held.clear()}

  function poll(){raf=requestAnimationFrame(poll);
    if(!settings.enabled||document.hidden||typing()){if(held.size)releaseAll();return}
    const pads=[...(navigator.getGamepads?.()||[])].filter(p=>p&&p.connected);if(!pads.length){if(held.size)releaseAll();return}
    // native-pad games (they read the pad themselves) still get the SELECT+START combo; while the SYSTEM MENU is open the pad drives it as keys
    if(NATIVE_PAD_VIEWS.has(view)&&!window.ArcadeGridzSystemMenu?.isOpen?.()){if(held.size)releaseAll();const c=pads.some(p=>p.buttons[8]?.pressed&&p.buttons[9]?.pressed);
      if(c){if(!comboT)comboT=performance.now();else if(!comboFired&&performance.now()-comboT>600){comboFired=true;dispatchEvent(new CustomEvent(window.ArcadeGridzSystemMenu?"arcadegridz:system":"arcadegridz:home"))}}else{comboT=0;comboFired=false}
      latchNext=true;return}
    const want={};const dz=Number(settings.deadzone)||DEFAULTS.deadzone;
    for(const p of pads){const b=i=>{const j=settings.swapAB&&(i===0||i===1)?1-i:i;return !!p.buttons[j]?.pressed};
      for(const [i,code] of Object.entries(BUTTONS))if(b(+i))want[code]=true;
      const ax=p.axes[0]||0,ay=p.axes[1]||0;
      if(ax<-dz)want.ArrowLeft=true;if(ax>dz)want.ArrowRight=true;if(ay<-dz)want.ArrowUp=true;if(ay>dz)want.ArrowDown=true}
    // hold SELECT + START for 0.6s: in a game it opens the SYSTEM MENU (sysmenu.js: exit/reload/...), otherwise home.
    // Also matches the mapped keys so pads with non-standard Select/Start indices still work.
    const homeCombo=pads.some(p=>p.buttons[8]?.pressed&&p.buttons[9]?.pressed)||(want.KeyM&&want.KeyP);
    if(homeCombo){if(!comboT)comboT=performance.now();else if(!comboFired&&performance.now()-comboT>600){comboFired=true;dispatchEvent(new CustomEvent(window.ArcadeGridzSystemMenu?"arcadegridz:system":"arcadegridz:home"))}}else{comboT=0;comboFired=false}
    // a button still held from the previous screen (e.g. the A that picked EXIT GAME) must not fire on the next one
    if(latchNext){latchNext=false;latched.clear();for(const k in want)if(want[k])latched.add(k)}
    for(const k of [...latched]){if(want[k])delete want[k];else latched.delete(k)}
    for(const code of new Set([...Object.values(BUTTONS),...held.keys()]))set(code,!!want[code])}

  function glyphs(id){if(settings.glyphs!=="auto")return settings.glyphs;return /054c|playstation|dualsense|dualshock/i.test(id)?"playstation":/057e|nintendo|switch|joy-con/i.test(id)?"nintendo":"xbox"}
  function toast(msg){const t=document.createElement("div");t.className="ag-pad-toast";t.textContent=msg;t.setAttribute("role","status");
    Object.assign(t.style,{position:"fixed",left:"50%",bottom:"24px",transform:"translateX(-50%)",zIndex:9999,padding:"10px 16px",borderRadius:"10px",background:"rgba(12,8,24,.92)",color:"#fff",border:"1px solid #ff2bd6",boxShadow:"0 0 18px rgba(255,43,214,.5)",font:"600 13px/1.2 system-ui,sans-serif",letterSpacing:".04em",pointerEvents:"none"});
    document.body.appendChild(t);setTimeout(()=>t.remove(),2600)}
  addEventListener("gamepadconnected",e=>{if(!settings.enabled)return;toast(`🎮 ${glyphs(e.gamepad.id).toUpperCase()} CONTROLLER CONNECTED`);if(!raf)poll()});
  addEventListener("gamepaddisconnected",()=>{releaseAll();try{window.ArcadeGridzActiveGame?.pauseForFocus?.()}catch{}toast("🎮 CONTROLLER DISCONNECTED")});
  addEventListener("blur",releaseAll);

  window.ArcadeGridzPad=Object.freeze({
    settings:()=>({...settings}),
    update(patch){adopt({...settings,...patch})},
    glyphs:()=>{const p=[...(navigator.getGamepads?.()||[])].find(Boolean);return p?glyphs(p.id):null},
    rumble(ms=120,strength=.6){if(!settings.vibration)return;for(const p of navigator.getGamepads?.()||[]){p?.vibrationActuator?.playEffect?.("dual-rumble",{duration:ms,strongMagnitude:strength,weakMagnitude:strength}).catch?.(()=>{})}}
  });
  if([...(navigator.getGamepads?.()||[])].some(Boolean))poll();
})();
