(() => {
"use strict";
const API="https://rustlogix-metabot-api.onrender.com";
const m=location.pathname.match(/^\/players\/(\d+)/); if(!m)return;
const playerId=m[1], PANEL="rustlogix-bm-overview";
function secondsFromDuration(v){
 if(!v)return null;
 const m=v.match(/^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
 if(!m)return null;
 const n=Number(m[1]||0)*86400+Number(m[2]||0)*3600+Number(m[3]||0)*60+Number(m[4]||0);
 return Number.isFinite(n)&&n>0?Math.round(n):null;
}
function fmt(s){return Math.floor(s/3600).toLocaleString("es-CL")+":"+String(Math.floor((s%3600)/60)).padStart(2,"0")}
function findRustTime(){
 const found=[];
 for(const node of document.querySelectorAll("time[datetime]")){
  const seconds=secondsFromDuration(node.getAttribute("datetime")); if(!seconds)continue;
  let p=node.parentElement;
  for(let d=0;p&&d<7;d++,p=p.parentElement){
   const t=(p.innerText||"").replace(/\s+/g," ").trim();
   if(t.length<=1800&&/\bRust\b/i.test(t)){found.push({seconds,depth:d});break;}
  }
 }
 found.sort((a,b)=>a.depth-b.depth);return found[0]||null;
}
function refresh(){
 const panel=document.getElementById(PANEL);if(!panel)return;
 const r=findRustTime();panel.dataset.seconds=r?String(r.seconds):"";
 const message=r?"Rust: "+fmt(r.seconds):"No se encontró el tiempo de Rust.";
 const status=panel.querySelector(".rl-status");if(status.textContent!==message)status.textContent=message;
 panel.querySelector("button").disabled=!r;
}
function start(){
 if(document.getElementById(PANEL))return;
 const panel=document.createElement("div");panel.id=PANEL;
 panel.innerHTML='<div class="rl-title">RUSTLOGIX · BATTLEMETRICS</div><div class="rl-status">Buscando el tiempo de Rust…</div><button type="button">Enviar a RustLogix</button><div class="rl-foot">Solo lee los datos visibles de este perfil.</div>';
 const style=document.createElement("style");
 style.textContent='#'+PANEL+'{position:fixed;z-index:2147483647;right:18px;bottom:18px;width:290px;padding:16px;background:#10141d;color:#f4f6fb;border:1px solid #39445a;border-radius:12px;box-shadow:0 8px 32px #0009;font:13px/1.45 Arial,sans-serif}#'+PANEL+' .rl-title{font-weight:800;letter-spacing:1px;font-size:11px;color:#aab8d2;margin-bottom:10px}#'+PANEL+' .rl-status{font-size:17px;font-weight:700;margin-bottom:12px}#'+PANEL+' button{width:100%;border:0;border-radius:7px;padding:10px;background:#d5ff45;color:#111827;font-weight:800;cursor:pointer}#'+PANEL+' button:disabled{opacity:.55;cursor:wait}#'+PANEL+' .rl-foot{font-size:10px;color:#98a2b3;margin-top:9px}';
 document.documentElement.append(style,panel);
 panel.querySelector("button").addEventListener("click",async()=>{
  const r=findRustTime(),b=panel.querySelector("button"),label=panel.querySelector(".rl-status");if(!r)return;
  b.disabled=true;label.textContent="Enviando "+fmt(r.seconds)+"…";
  try{
   const response=await fetch(API+"/api/players/"+encodeURIComponent(playerId)+"/overview-playtime",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({totalSeconds:r.seconds,formatted:fmt(r.seconds),source:"battlemetrics-browser"})});
   const data=await response.json().catch(()=>({}));if(!response.ok||!data.ok)throw new Error(data.error||"HTTP "+response.status);
   label.textContent="Enviado: Rust "+fmt(r.seconds)+" ✓";
  }catch(e){label.textContent="Error al enviar: "+e.message}
  finally{b.disabled=false}
 });
 refresh();
 const observer=new MutationObserver(refresh);observer.observe(document.body,{childList:true,subtree:true});
 setTimeout(refresh,1500);setTimeout(refresh,4000);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();