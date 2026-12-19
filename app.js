const toggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
toggle?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
});
nav?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  nav.classList.remove("open");
  toggle?.setAttribute("aria-expanded", "false");
}));

/* RUSTLOGIX — NOTICIAS AGRUPADAS POR JUEGO */
const statusEl = document.querySelector("#news-status");
const refreshButton = document.querySelector("#refresh-news");
const MAX_AGE_DAYS = 45;
const feeds = [
  { group:"rust", game:"RUST", query:'Rust game Facepunch update wipe patch OR roadmap when:45d', label:"SUPERVIVENCIA", image:"image-rust" },
  { group:"lol", game:"LEAGUE OF LEGENDS", query:'League of Legends Riot patch champion esports when:45d', label:"MOBA / COMPETITIVO", image:"image-lol" },
  { group:"other", game:"VALORANT", query:'VALORANT Riot Games update esports when:45d', label:"FPS", image:"image-lol" },
  { group:"other", game:"FORTNITE", query:'Fortnite update Epic Games esports when:45d', label:"BATTLE ROYALE", image:"image-setup" },
  { group:"other", game:"MINECRAFT", query:'Minecraft update Mojang news when:45d', label:"SANDBOX", image:"image-rust" },
  { group:"other", game:"GRAND THEFT AUTO", query:'GTA VI Grand Theft Auto news Rockstar when:45d', label:"MUNDO ABIERTO", image:"image-setup" },
  { group:"gaming", game:"GAMING", query:'videojuegos industria gaming eventos esports when:45d', label:"INDUSTRIA", image:"image-setup" }
];

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function cleanText(value) {
  const node=document.createElement("div"); node.innerHTML=value || "";
  return (node.textContent || "").replace(/\s+/g," ").trim();
}
function dateLabel(value) {
  const date=new Date(value);
  if(Number.isNaN(date.getTime())) return "FECHA NO DISPONIBLE";
  return new Intl.DateTimeFormat("es-CL",{day:"2-digit",month:"short",year:"numeric"}).format(date).toUpperCase();
}
async function fetchWithTimeout(url, ms=9000) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  try { return await fetch(url,{signal:controller.signal,cache:"no-store"}); }
  finally { clearTimeout(timer); }
}
async function fetchFeed(feed) {
  const rssUrl="https://news.google.com/rss/search?q="+encodeURIComponent(feed.query)+"&hl=es-419&gl=CL&ceid=CL:es-419";
  const apiUrl="https://api.rss2json.com/v1/api.json?rss_url="+encodeURIComponent(rssUrl);
  try {
    const response=await fetchWithTimeout(apiUrl);
    if(!response.ok) throw new Error("RSS2JSON HTTP "+response.status);
    const data=await response.json();
    if(data.status==="ok" && Array.isArray(data.items) && data.items.length) {
      return data.items.map(item=>({title:item.title,description:item.description,link:item.link,pubDate:item.pubDate,source:item.author || feed.game,game:feed.game,group:feed.group,label:feed.label,image:feed.image}));
    }
  } catch(error) { console.warn("RSS2JSON no disponible ("+feed.game+"):",error.message); }
  const proxy="https://api.allorigins.win/raw?url="+encodeURIComponent(rssUrl);
  const response=await fetchWithTimeout(proxy);
  if(!response.ok) throw new Error("No se pudo consultar "+feed.game);
  const xml=new DOMParser().parseFromString(await response.text(),"text/xml");
  if(xml.querySelector("parsererror")) throw new Error("RSS inválido: "+feed.game);
  return Array.from(xml.querySelectorAll("item")).map(item=>({
    title:item.querySelector("title")?.textContent || "",
    description:item.querySelector("description")?.textContent || "",
    link:item.querySelector("link")?.textContent || "",
    pubDate:item.querySelector("pubDate")?.textContent || "",
    source:feed.game,game:feed.game,group:feed.group,label:feed.label,image:feed.image
  }));
}
function card(item) {
  const title=escapeHTML(cleanText(item.title));
  const desc=escapeHTML(cleanText(item.description).slice(0,160));
  const link=/^https?:\/\//i.test(item.link || "") ? escapeHTML(item.link) : "#";
  return `<article class="feature-card live-news-card">
    <div class="card-image ${item.image}"><span class="tag">${escapeHTML(item.label)}</span></div>
    <div class="card-body"><div class="card-meta">${escapeHTML(item.source || item.game)} <span>•</span> ${dateLabel(item.pubDate)}</div>
    <h3>${title}</h3><p>${desc || "Abre la noticia original para conocer todos los detalles."}</p>
    <a class="read-link" href="${link}" target="_blank" rel="noopener noreferrer">Leer noticia <span>↗</span></a></div></article>`;
}
function recentUnique(items) {
  const cutoff=Date.now()-MAX_AGE_DAYS*24*60*60*1000;
  const seen=new Set();
  return items.filter(item=>{
    const time=new Date(item.pubDate).getTime();
    if(!item.title || !item.link || !/^https?:\/\//i.test(item.link) || !Number.isFinite(time) || time<cutoff || time>Date.now()+86400000) return false;
    const key=cleanText(item.title).toLowerCase();
    if(seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a,b)=>new Date(b.pubDate)-new Date(a.pubDate));
}
function renderGrid(selector,items,emptyMessage) {
  const el=document.querySelector(selector); if(!el) return;
  el.innerHTML=items.length ? items.slice(0,6).map(card).join("") : `<p class="news-empty">${emptyMessage}</p>`;
}
function renderOtherGames(items) {
  const root=document.querySelector("#news-other-games"); if(!root) return;
  const games=["VALORANT","FORTNITE","MINECRAFT","GRAND THEFT AUTO"];
  root.innerHTML=games.map(game=>{
    const list=items.filter(item=>item.game===game).slice(0,3);
    return `<div class="other-game-block"><div class="other-game-heading"><h4>${game}</h4><span>${list.length} NOTICIAS</span></div><div class="news-grid">${list.length?list.map(card).join(""):'<p class="news-empty">No hay noticias recientes de este juego.</p>'}</div></div>`;
  }).join("");
}
async function loadNews() {
  if(!statusEl || !refreshButton) return;
  statusEl.textContent="ACTUALIZANDO NOTICIAS…"; refreshButton.disabled=true;
  try {
    const results=await Promise.allSettled(feeds.map(fetchFeed));
    const fetched=results.filter(r=>r.status==="fulfilled").flatMap(r=>r.value);
    const items=recentUnique(fetched);
    renderGrid("#news-rust",items.filter(x=>x.group==="rust"),"No encontramos noticias recientes de Rust.");
    renderGrid("#news-lol",items.filter(x=>x.group==="lol"),"No encontramos noticias recientes de League of Legends.");
    renderOtherGames(items.filter(x=>x.group==="other"));
    renderGrid("#news-gaming",items.filter(x=>x.group==="gaming"),"No encontramos noticias generales recientes.");
    const failed=results.filter(r=>r.status==="rejected").length;
    statusEl.textContent=items.length
      ? "ÚLTIMAS NOTICIAS · ACTUALIZADO "+new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date())+(failed?" · "+failed+" FUENTES SIN RESPUESTA":"")
      : "NO HAY NOTICIAS RECIENTES · INTENTA ACTUALIZAR";
  } catch(error) {
    console.error("Error cargando noticias RustLogix:",error);
    statusEl.textContent="NO SE PUDO ACTUALIZAR";
  } finally { refreshButton.disabled=false; }
}
refreshButton?.addEventListener("click",loadNews);
loadNews();
window.setInterval(loadNews,30*60*1000);
