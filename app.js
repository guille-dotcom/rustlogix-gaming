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
const MAX_AGE_DAYS = 60;

/* Consultas más amplias: el filtrado de antigüedad se hace después,
   para no depender del operador when: de Google Noticias. */
const feeds = [
  { group:"rust", game:"RUST", query:'Rust Facepunch game update wipe survival', label:"SUPERVIVENCIA", image:"image-rust" },
  { group:"lol", game:"LEAGUE OF LEGENDS", query:'League of Legends Riot Games parche campeones esports', label:"MOBA / COMPETITIVO", image:"image-lol" },
  { group:"other", game:"VALORANT", query:'VALORANT Riot Games update esports', label:"FPS", image:"image-lol" },
  { group:"other", game:"FORTNITE", query:'Fortnite Epic Games update esports', label:"BATTLE ROYALE", image:"image-setup" },
  { group:"other", game:"MINECRAFT", query:'Minecraft Mojang update news', label:"SANDBOX", image:"image-rust" },
  { group:"other", game:"GRAND THEFT AUTO", query:'Grand Theft Auto GTA Rockstar Games', label:"MUNDO ABIERTO", image:"image-setup" },
  { group:"gaming", game:"GAMING", query:'videojuegos industria gaming eventos esports', label:"INDUSTRIA", image:"image-setup" }
];

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function cleanText(value) {
  const node=document.createElement("div");
  node.innerHTML=value || "";
  return (node.textContent || "").replace(/\s+/g," ").trim();
}
function dateLabel(value) {
  const date=new Date(value);
  if(Number.isNaN(date.getTime())) return "FECHA NO DISPONIBLE";
  return new Intl.DateTimeFormat("es-CL",{day:"2-digit",month:"short",year:"numeric"}).format(date).toUpperCase();
}
async function fetchWithTimeout(url, ms=11000) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  try {
    const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
    if(!response.ok) throw new Error("HTTP "+response.status);
    return response;
  } finally {
    clearTimeout(timer);
  }
}
function normalizeItems(items, feed) {
  return items.map(item=>({
    title:item.title || "",
    description:item.description || item.content || "",
    link:item.link || "",
    pubDate:item.pubDate || item.published || item.isoDate || "",
    source:item.author || item.source || feed.game,
    game:feed.game, group:feed.group, label:feed.label, image:feed.image
  }));
}
function parseRSS(xmlText, feed) {
  const xml=new DOMParser().parseFromString(xmlText,"text/xml");
  if(xml.querySelector("parsererror")) throw new Error("Respuesta RSS no válida");
  const items=Array.from(xml.querySelectorAll("item")).map(item=>({
    title:item.querySelector("title")?.textContent || "",
    description:item.querySelector("description")?.textContent || "",
    link:item.querySelector("link")?.textContent || "",
    pubDate:item.querySelector("pubDate")?.textContent || "",
    source:item.querySelector("source")?.textContent || feed.game
  }));
  return normalizeItems(items,feed);
}
async function fetchFeed(feed) {
  const rssUrl="https://news.google.com/rss/search?q="+encodeURIComponent(feed.query)+"&hl=es-419&gl=CL&ceid=CL:es-419";
  const attempts = [
    async () => {
      const url="https://api.rss2json.com/v1/api.json?rss_url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      const data=await response.json();
      if(data.status!=="ok" || !Array.isArray(data.items)) throw new Error("RSS2JSON sin resultados válidos");
      return normalizeItems(data.items,feed);
    },
    async () => {
      const url="https://api.allorigins.win/raw?url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      return parseRSS(await response.text(),feed);
    },
    async () => {
      const url="https://corsproxy.io/?url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      return parseRSS(await response.text(),feed);
    }
  ];
  // Probar los servicios al mismo tiempo y usar el primero que responda.
  // Así una fuente lenta no obliga a esperar a que fallen las anteriores.
  return Promise.any(attempts.map(attempt=>attempt()));
}
function recentUnique(items) {
  const cutoff=Date.now()-MAX_AGE_DAYS*24*60*60*1000;
  const seen=new Set();
  return items.filter(item=>{
    const time=new Date(item.pubDate).getTime();
    if(!item.title || !item.link || !/^https?:\/\//i.test(item.link) ||
       !Number.isFinite(time) || time<cutoff || time>Date.now()+86400000) return false;
    const key=cleanText(item.title).toLowerCase();
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a,b)=>new Date(b.pubDate)-new Date(a.pubDate));
}
function bindNewsImages(root=document) {
  root.querySelectorAll(".news-card-image").forEach(img=>{
    if(img.dataset.fallbackBound==="1") return;
    img.dataset.fallbackBound="1";
    img.addEventListener("error",()=>{
      const original=img.dataset.originalSrc || img.src;
      const attempt=Number(img.dataset.fallbackAttempt || "0");
      const clean=original.replace(/^https?:\/\//i,"");
      const encoded=encodeURIComponent(clean);
      const alternatives=[
        "https://images.weserv.nl/?url="+encoded+"&output=webp",
        "https://wsrv.nl/?url="+encoded+"&output=webp"
      ];
      if(attempt<alternatives.length) {
        img.dataset.fallbackAttempt=String(attempt+1);
        img.src=alternatives[attempt];
      } else {
        const frame=img.closest(".card-image");
        img.remove();
        frame?.classList.remove("has-news-image");
        frame?.classList.add("image-unavailable");
      }
    });
  });
}
function card(item) {
  const title=escapeHTML(cleanText(item.title));
  const desc=escapeHTML(cleanText(item.description).slice(0,160));
  const link=/^https?:\/\//i.test(item.link || "") ? escapeHTML(item.link) : "#";
  const image=item.image&&/^https?:\/\//i.test(item.image)
    ? `<img class="news-card-image" src="${escapeHTML(item.image)}" data-original-src="${escapeHTML(item.image)}" alt="${title}" loading="lazy">`
    : "";
  const imageClass=image ? " has-news-image" : " image-unavailable";
  return `<article class="feature-card live-news-card">
    <div class="card-image${imageClass}">${image}<span class="tag">${escapeHTML(item.label)}</span></div>
    <div class="card-body"><div class="card-meta">${escapeHTML(item.source || item.game)} <span>•</span> ${dateLabel(item.pubDate)}</div>
    <h3>${title}</h3><p>${desc || "Abre la noticia original para conocer todos los detalles."}</p>
    <a class="read-link" href="${link}" target="_blank" rel="noopener noreferrer">Leer noticia <span>↗</span></a></div></article>`;
}
function renderGrid(selector,items,emptyMessage) {
  const el=document.querySelector(selector);
  if(!el) return;
  el.innerHTML=items.length ? items.slice(0,6).map(card).join("") : `<p class="news-empty">${emptyMessage}</p>`;
  bindNewsImages(el);
}
function renderOtherGames(items) {
  const root=document.querySelector("#news-other-games");
  if(!root) return;
  const games=["VALORANT","FORTNITE","MINECRAFT","GRAND THEFT AUTO"];
  root.innerHTML=games.map(game=>{
    const list=items.filter(item=>item.game===game).slice(0,3);
    return `<div class="other-game-block"><div class="other-game-heading"><h4>${game}</h4><span>${list.length} NOTICIAS</span></div><div class="news-grid">${list.length?list.map(card).join(""):'<p class="news-empty">No hay noticias recientes de este juego.</p>'}</div></div>`;
  }).join("");
  bindNewsImages(root);
}

async function loadDrops() {
  const root=document.querySelector("#rust-drops-live");
  const updated=document.querySelector("#drops-updated");
  if(!root) return;
  try {
    const response=await fetch("drops.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("No hay datos publicados todavía");
    const data=await response.json();
    const platforms=Array.isArray(data.platforms)?data.platforms:[];
    const platformConfig=[
      {id:"twitch",label:"Twitch Drops",url:"https://twitch.facepunch.com/"},
      {id:"kick",label:"Kick Drops",url:"https://kick.facepunch.com/"}
    ];
    const cards=platformConfig.map(config=>{
      const platform=platforms.find(item=>item.id===config.id);
      const status=platform&&platform.status;
      if(!platform||status==="inactive"||status==="ended"||status==="none"||status==="unavailable") {
        return '<article class="drops-platform '+config.id+'-drops"><div class="drops-platform-top"><span class="drops-platform-name">'+config.label+'</span><span class="drops-state"><i></i>SIN CAMPAÑAS</span></div><h5>No hay campañas activas</h5><p class="drops-dates">Actualmente no hay recompensas disponibles en '+(config.id==="twitch"?"Twitch":"Kick")+'.</p><a class="drops-link" href="'+config.url+'" target="_blank" rel="noopener noreferrer">CONSULTAR CAMPAÑA OFICIAL ↗</a></article>';
      }
      if(status!=="active"&&status!=="upcoming") {
        return '<article class="drops-platform '+config.id+'-drops"><div class="drops-platform-top"><span class="drops-platform-name">'+config.label+'</span><span class="drops-state"><i></i>ESTADO NO DISPONIBLE</span></div><h5>No se pudo confirmar la campaña</h5><p class="drops-dates">Vuelve a consultar la fuente oficial.</p><a class="drops-link" href="'+config.url+'" target="_blank" rel="noopener noreferrer">ABRIR FUENTE OFICIAL ↗</a></article>';
      }
      const state=status==="active"?"ACTIVO":"PRÓXIMAMENTE";
      const stateClass=status==="active"?"is-active":"is-upcoming";
      const dateText=platform.startChile&&platform.endChile
        ? escapeHTML(platform.startChile+" — "+platform.endChile+" (Chile)")
        : "Fechas oficiales no disponibles";
      const rewards=(platform.drops||[]).map(drop=>{
        const image=drop.image&&String(drop.image).startsWith("https://")
          ? '<img src="'+escapeHTML(drop.image)+'" alt="" loading="lazy">'
          : '<span class="reward-placeholder">✦</span>';
        return '<li class="reward-tile">'+image+'<span class="reward-info"><strong>'+escapeHTML(drop.name)+'</strong><small>'+escapeHTML(drop.watch||"Tiempo no indicado")+'</small></span></li>';
      }).join("");
      return '<article class="drops-platform '+escapeHTML(config.id)+'-drops"><div class="drops-platform-top"><span class="drops-platform-name">'+escapeHTML(platform.label||config.label)+'</span><span class="drops-state '+stateClass+'"><i></i>'+state+'</span></div><h5>'+escapeHTML(platform.campaign||"Campaña oficial")+'</h5><p class="drops-dates">'+dateText+'</p><ul class="drops-rewards">'+rewards+'</ul><a class="drops-link" href="'+escapeHTML(platform.url||config.url)+'" target="_blank" rel="noopener noreferrer">VER CAMPAÑA Y STREAMERS ↗</a></article>';
    });
    root.innerHTML=cards.join("");
    if(updated) updated.textContent="VERIFICADO "+new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt||Date.now()));
  } catch(error) {
    console.warn("RustLogix: no se pudieron actualizar los Drops",error);
    root.innerHTML='<p class="news-empty">No se pudo consultar Facepunch ahora. Se volverá a intentar automáticamente.</p>';
    if(updated) updated.textContent="FUENTES NO DISPONIBLES";
  }
}

async function loadRustStore() {
  const root=document.querySelector("#rust-store-items");
  const expiry=document.querySelector("#rust-store-expiry");
  const updated=document.querySelector("#rust-store-updated");
  if(!root) return;
  try {
    const response=await fetch("rust-store.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("Datos de la tienda aún no publicados");
    const data=await response.json();
    const items=Array.isArray(data.items)?data.items:[];
    if(!items.length) {
      root.innerHTML='<p class="news-empty">No hay artículos limitados disponibles en este momento. Volveremos a comprobarlo.</p>';
    } else {
      root.innerHTML=items.map(item=>{
        const image=item.image&&/^https?:\/\//i.test(item.image)
          ? '<img src="'+escapeHTML(item.image)+'" alt="'+escapeHTML(item.name)+'" loading="lazy">'
          : '<div class="rust-store-no-image">RUST</div>';
        const price=item.price!=null&&Number.isFinite(Number(item.price))?'$'+Number(item.price).toFixed(2)+' USD':'Precio en Steam';
        return '<article class="rust-store-item">'+image+'<div class="rust-store-item-info"><span class="rust-store-limited">LIMITADA</span><h5>'+escapeHTML(item.name)+'</h5><strong>'+price+'</strong><a href="'+escapeHTML(item.url||"https://store.steampowered.com/itemstore/252490/browse/?filter=Limited")+'" target="_blank" rel="noopener noreferrer">VER EN STEAM ↗</a></div></article>';
      }).join("");
    }
    if(expiry) {
      const end=new Date(data.endsAt||"");
      expiry.textContent=Number.isNaN(end.getTime())?"ROTACIÓN SEMANAL": "DISPONIBLE HASTA "+new Intl.DateTimeFormat("es-CL",{weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"America/Santiago"}).format(end).toUpperCase();
    }
    if(updated) updated.textContent="DATOS "+(data.updatedAt?new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt)):"ACTUALIZADOS")+" · "+items.length+" ARTÍCULOS";
  } catch(error) {
    console.warn("RustLogix: no se pudo cargar la tienda semanal",error);
    root.innerHTML='<p class="news-empty">No se pudo consultar la tienda ahora. Se volverá a intentar automáticamente.</p>';
    if(expiry) expiry.textContent="TIENDA NO DISPONIBLE";
    if(updated) updated.textContent="ESPERANDO ACTUALIZACIÓN";
  }
}

async function loadNews() {
  if(!statusEl || !refreshButton) return;
  statusEl.textContent="ACTUALIZANDO NOTICIAS…";
  refreshButton.disabled=true;
  try {
    const response=await fetch("news.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("El archivo de noticias todavía no está publicado");
    const data=await response.json();
    const items=recentUnique(Array.isArray(data.items)?data.items:[]);
    renderGrid("#news-rust",items.filter(item=>item.group==="rust"),"No encontramos noticias recientes de Rust.");
    renderGrid("#news-lol",items.filter(item=>item.group==="lol"),"No encontramos noticias recientes de League of Legends.");
    renderOtherGames(items.filter(item=>item.group==="other"));
    renderGrid("#news-gaming",items.filter(item=>item.group==="gaming"),"No encontramos noticias generales recientes.");
    const failed=Array.isArray(data.failed)?data.failed.length:0;
    const updated=new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt||Date.now()));
    statusEl.textContent=items.length
      ? "ÚLTIMAS NOTICIAS · ACTUALIZADO "+updated+(failed?" · "+failed+" FUENTES SIN RESPUESTA":"")
      : "NO HAY NOTICIAS RECIENTES · SE ACTUALIZARÁN AUTOMÁTICAMENTE";
  } catch(error) {
    console.error("Error cargando noticias RustLogix:",error);
    statusEl.textContent="NOTICIAS EN ACTUALIZACIÓN · INTENTA EN UNOS MINUTOS";
  } finally {
    refreshButton.disabled=false;
  }
}
refreshButton?.addEventListener("click",()=>{loadNews();loadDrops();loadRustStore();});
loadNews();
loadDrops();
loadRustStore();
window.setInterval(loadNews,30*60*1000);
window.setInterval(loadDrops,10*60*1000);
window.setInterval(loadRustStore,20*60*1000);

/* GUÍAS DE LA COMUNIDAD */
function getYoutubeId(value){try{const u=new URL(value);if(u.hostname==="youtu.be")return u.pathname.split("/").filter(Boolean)[0]||null;if(!["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname))return null;if(u.pathname==="/watch")return u.searchParams.get("v");const p=u.pathname.split("/").filter(Boolean);return ["embed","shorts","live"].includes(p[0])?p[1]||null:null;}catch{return null;}}
async function loadCommunityGuides(){const c=document.querySelector("#construction-guides"),e=document.querySelector("#electricity-guides");if(!c&&!e)return;try{const res=await fetch("guias.json?t="+Date.now(),{cache:"no-store"});if(!res.ok)throw Error("HTTP "+res.status);const data=await res.json(),items=Array.isArray(data.items)?data.items:[];const esc=escapeHTML;function render(cat,root){if(!root)return;const list=items.filter(x=>x.category===cat&&getYoutubeId(x.youtube));root.innerHTML=list.length?list.map(x=>{const id=getYoutubeId(x.youtube),channel=/^https:\/\//i.test(x.channel||"")?esc(x.channel):"#";return '<article class="rust-community-guide"><div class="community-guide-video"><iframe src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'" title="'+esc(x.title)+'" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><div class="community-guide-info"><span class="guide-category">'+(cat==="construccion"?"BASE DE LA COMUNIDAD":"TUTORIAL DE ELECTRICIDAD")+'</span><h4>'+esc(x.title)+'</h4><p>'+esc(x.description||"")+'</p><div class="community-guide-by">CREADO POR <strong>'+esc(x.creator)+'</strong></div><a class="read-link" href="'+channel+'" target="_blank" rel="noopener noreferrer">VISITAR CANAL ↗</a></div></article>';}).join(""):'<p class="news-empty">Todavía no hay publicaciones en esta categoría.</p>';}render("construccion",c);render("electricidad",e);const cc=document.querySelector("#construction-count"),ec=document.querySelector("#electricity-count");if(cc)cc.textContent=items.filter(x=>x.category==="construccion"&&getYoutubeId(x.youtube)).length+" PUBLICACIONES";if(ec)ec.textContent=items.filter(x=>x.category==="electricidad"&&getYoutubeId(x.youtube)).length+" PUBLICACIONES";}catch(err){[c,e].filter(Boolean).forEach(root=>root.innerHTML='<p class="news-empty">No se pudieron cargar las publicaciones. Inténtalo más tarde.</p>');console.warn(err);}}
loadCommunityGuides();


/* CATÁLOGO DE CAMPEONES DE LEAGUE OF LEGENDS */
async function loadLolChampions(){
  const grid=document.querySelector("#lol-champion-grid");
  const status=document.querySelector("#lol-champion-status");
  if(!grid||!status)return;
  const search=document.querySelector("#lol-champion-search");
  const filters=[...document.querySelectorAll(".lol-lane-filter")];
  const modal=document.querySelector("#lol-champion-modal");
  let lane="all",query="",champions=[];
  const laneNames={top:"TOP",jungle:"JUNGLA",mid:"MEDIO",bot:"ADC",support:"SOPORTE"};
  const roleMap={
    top:"Aatrox,Akali,Ambessa,Aurora,Camille,Cho'Gath,Darius,Dr. Mundo,Fiora,Gangplank,Garen,Gnar,Gragas,Gwen,Heimerdinger,Illaoi,Irelia,Jax,Jayce,K'Sante,Kayle,Kennen,Kled,Malphite,Mordekaiser,Nasus,Olaf,Ornn,Pantheon,Quinn,Renekton,Rengar,Riven,Rumble,Sett,Shen,Singed,Sion,Skarner,Smolder,Sylas,Tahm Kench,Teemo,Trundle,Tryndamere,Udyr,Urgot,Vayne,Volibear,Warwick,Wukong,Yasuo,Yone,Yorick,Zaahen,Zac",
    jungle:"Amumu,Ambessa,Bel'Veth,Brand,Briar,Diana,Ekko,Elise,Evelynn,Fiddlesticks,Gragas,Graves,Gwen,Hecarim,Ivern,Jarvan IV,Jax,Karthus,Kayn,Kha'Zix,Kindred,Lee Sin,Lillia,Maokai,Master Yi,Nidalee,Nocturne,Nunu & Willump,Pantheon,Poppy,Rammus,Rek'Sai,Rengar,Shaco,Shyvana,Trundle,Udyr,Vi,Viego,Volibear,Warwick,Wukong,Xin Zhao,Zac,Zed",
    mid:"Ahri,Akali,Akshan,Anivia,Annie,Aurelion Sol,Aurora,Azir,Cassiopeia,Corki,Diana,Ekko,Fizz,Galio,Gragas,Heimerdinger,Hwei,Irelia,Jayce,Kassadin,Katarina,LeBlanc,LeBlanc,Lissandra,Locke,Lux,Malphite,Malzahar,Mel,Naafiri,Neeko,Orianna,Pantheon,Qiyana,Rumble,Ryze,Smolder,Sylas,Syndra,Taliyah,Tristana,Twisted Fate,Veigar,Vel'Koz,Vex,Viktor,Vladimir,Yasuo,Yone,Zed,Ziggs,Zoe",
    bot:"Aphelios,Ashe,Caitlyn,Corki,Draven,Ezreal,Jhin,Jinx,Kai'Sa,Kalista,Kog'Maw,Lucian,Miss Fortune,Nilah,Samira,Senna,Seraphine,Smolder,Sivir,Tristana,Twitch,Varus,Vayne,Xayah,Yasuo,Yunara,Zeri,Ziggs",
    support:"Alistar,Amumu,Annie,Ashe,Bard,Blitzcrank,Brand,Braum,Galio,Heimerdinger,Hwei,Janna,Karma,Leona,Lulu,Lux,Maokai,Mel,Milio,Morgana,Nami,Nautilus,Neeko,Pyke,Rakan,Rell,Renata Glasc,Senna,Seraphine,Shaco,Shen,Sona,Soraka,Swain,Tahm Kench,Taric,Teemo,Thresh,Twitch,Vel'Koz,Xerath,Yuumi,Zac,Zilean,Zyra"
  };
  const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const ids={ "Aurelion Sol":"AurelionSol","Cho'Gath":"Chogath","Dr. Mundo":"DrMundo","Fiddlesticks":"Fiddlesticks","Jarvan IV":"JarvanIV","Kai'Sa":"Kaisa","Kha'Zix":"Khazix","Kog'Maw":"KogMaw","LeBlanc":"Leblanc","Lee Sin":"LeeSin","Master Yi":"MasterYi","Miss Fortune":"MissFortune","Nunu & Willump":"Nunu","Rek'Sai":"RekSai","Renata Glasc":"Renata","Tahm Kench":"TahmKench","Twisted Fate":"TwistedFate","Vel'Koz":"Velkoz","Xin Zhao":"XinZhao","Wukong":"MonkeyKing"};
  try{
    const [response,localizedResponse]=await Promise.all([
      fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/en_US/champion.json",{cache:"force-cache"}),
      fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/es_MX/champion.json",{cache:"force-cache"})
    ]);
    if(!response.ok)throw Error("Data Dragon no disponible");
    const data=await response.json();
    const localizedData=localizedResponse.ok?await localizedResponse.json():null;
    const laneMap=Object.fromEntries(Object.entries(roleMap).map(([k,v])=>[k,new Set(v.split(","))]));
    champions=Object.values(data.data).map(ch=>{
      const lanes=Object.keys(laneMap).filter(key=>laneMap[key].has(ch.name));
      const translated=localizedData?.data?.[ch.id];
      return {...ch,nameEs:translated?.name||ch.name,titleEs:translated?.title||ch.title,blurbEs:translated?.blurb||ch.blurb,lanes,id:ids[ch.name]||ch.id};
    });
    /* COMPARADOR UNIVERSAL: genera la ficha estadística real para cualquier pareja. */
    const matchupLane=document.querySelector("#lol-matchup-lane");
    const matchupMine=document.querySelector("#lol-matchup-mine");
    const matchupEnemy=document.querySelector("#lol-matchup-enemy");
    const matchupButton=document.querySelector("#lol-matchup-check");
    const matchupResult=document.querySelector("#lol-matchup-result");
    const laneLabels={top:"Top",jungle:"Jungla",mid:"Medio",bot:"ADC",support:"Support"};
    const matchupSlugs={
      "Aurelion Sol":"aurelion-sol","Cho'Gath":"chogath","Dr. Mundo":"dr-mundo",
      "Jarvan IV":"jarvan-iv","Kai'Sa":"kaisa","Kha'Zix":"khazix","Kog'Maw":"kogmaw",
      "Lee Sin":"lee-sin","LeBlanc":"leblanc","Master Yi":"master-yi",
      "Miss Fortune":"miss-fortune","Nunu & Willump":"nunu","Rek'Sai":"reksai",
      "Renata Glasc":"renata-glasc","Tahm Kench":"tahm-kench","Twisted Fate":"twisted-fate",
      "Vel'Koz":"velkoz","Xin Zhao":"xin-zhao","Wukong":"wukong"
    };
    const matchupSlug=name=>matchupSlugs[name]||String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    function fillMatchupSelects(){
      if(!matchupMine||!matchupEnemy)return;
      const all=champions.slice().sort((x,y)=>x.name.localeCompare(y.name,"es"));
      const opts=all.map(ch=>'<option value="'+escapeHTML(ch.name)+'">'+escapeHTML(ch.nameEs)+'</option>').join("");
      const mineList=document.querySelector("#lol-matchup-mine-options");
      const enemyList=document.querySelector("#lol-matchup-enemy-options");
      if(mineList)mineList.innerHTML=opts;
      if(enemyList)enemyList.innerHTML=opts;
      matchupMine.value="Akali";matchupEnemy.value="Yone";
    }
    async function loadMatchupOpggCounters(champion,laneKey){
      const rolePath=({top:"top",jungle:"jungle",mid:"mid",bot:"bot",support:"support"})[laneKey]||"mid";
      const sourceUrl="https://op.gg/lol/champions/"+encodeURIComponent(matchupSlug(champion))+"/counters/"+rolePath;
      const response=await fetchWithTimeout("https://r.jina.ai/"+sourceUrl,20000);
      if(!response.ok)throw new Error("OP.GG no respondió (HTTP "+response.status+").");
      const markdown=await response.text();
      const lines=markdown.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
      const compact=value=>normalize(value).replace(/[^a-z0-9]/g,"");
      const resolveName=raw=>{
        const source=String(raw||"");
        const special=source.match(/Image:\s*([^†】\]]+?)(?:†|】|\]|$)/i);
        const markdownImage=source.match(/!?\[\s*(?:Image:\s*)?([^\]]+?)\s*\]\([^)]*\)/i);
        const cleaned=(special?.[1]||markdownImage?.[1]||source)
          .replace(/【[^】]*】/g," ")
          .replace(/!?\[[^\]]*\]\([^)]*\)/g," ")
          .replace(/<[^>]+>/g," ")
          .replace(/^Image:\s*/i,"")
          .replace(/^[*•#\-\s]+/,"")
          .replace(/\s+/g," ").trim();
        const key=compact(cleaned);
        if(!key)return null;
        return champions.filter(candidate=>{
          const name=compact(candidate.name),localized=compact(candidate.nameEs);
          return key===name||key===localized||key.endsWith(name)||key.endsWith(localized);
        }).sort((a,b)=>Math.max(compact(b.name).length,compact(b.nameEs).length)-Math.max(compact(a.name).length,compact(a.nameEs).length))[0]||null;
      };
      const records=[],seen=new Set();
      for(let i=0;i<lines.length;i++){
        const candidate=resolveName(lines[i]);
        if(!candidate||compact(candidate.name)===compact(champion)||seen.has(candidate.id))continue;
        let rate=null,games=null,rateLine=-1;
        for(let j=i+1;j<Math.min(lines.length,i+10);j++){
          const clean=lines[j].replace(/[*_\x60]/g," ").replace(/,/g,"").trim();
          const match=clean.match(/(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*%(?:\s|$)/);
          if(match){rate=Number(match[1]);rateLine=j;break;}
          if(resolveName(lines[j]))break;
        }
        if(rateLine>=0){
          for(let k=rateLine+1;k<Math.min(lines.length,rateLine+6);k++){
            const clean=lines[k].replace(/[*_\x60]/g," ").replace(/,/g,"").trim();
            const match=clean.match(/^(\d{1,7})$/);
            if(match){games=Number(match[1]);break;}
            if(resolveName(lines[k]))break;
          }
        }
        if(rate!==null&&rate>=0&&rate<=100&&Number.isFinite(games)&&games>0){
          records.push({champion:candidate,winRate:rate,games});
          seen.add(candidate.id);
        }
      }
      if(!records.length)throw new Error("OP.GG respondió, pero no pudimos interpretar sus filas de campeones para "+champion+".");
      const weak=records.filter(x=>x.winRate<50).sort((a,b)=>a.winRate-b.winRate||b.games-a.games).slice(0,5);
      const strong=records.filter(x=>x.winRate>50).sort((a,b)=>b.winRate-a.winRate||b.games-a.games).slice(0,5);
      const renderList=(items,message)=>items.length
        ?'<div class="lol-opgg-counter-list">'+items.map(item=>'<div class="lol-opgg-counter"><img src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/'+encodeURIComponent(item.champion.id)+'.png" alt="" loading="lazy"><span class="lol-opgg-counter-name"><b>'+escapeHTML(item.champion.nameEs)+'</b><small>'+item.games.toLocaleString("es-CL")+' partidas</small></span><strong>'+item.winRate.toFixed(2).replace(".",",")+'%</strong></div>').join("")+'</div>'
        :'<p class="lol-matchup-build-muted">'+message+'</p>';
      return '<section class="lol-matchup-counters"><div class="lol-opgg-counter-heading"><span>CONTADORES DE '+escapeHTML(champion.toUpperCase())+' · OP.GG · '+escapeHTML(rolePath.toUpperCase())+'</span><a href="'+escapeHTML(sourceUrl)+'" target="_blank" rel="noopener noreferrer">VER EN OP.GG ↗</a></div><div class="lol-opgg-counter-columns"><section><h5>DÉBIL CONTRA</h5>'+renderList(weak,"Sin datos por debajo del 50%.")+'</section><section><h5>FUERTE CONTRA</h5>'+renderList(strong,"Sin datos por encima del 50%.")+'</section></div><p class="lol-matchup-build-muted">Win rate de '+escapeHTML(champion)+' en cada enfrentamiento, según OP.GG.</p></section>';
    }
    const METABOT_API="https://rustlogix-metabot-api.onrender.com";
    let metabotTools=null;
    async function getMetaTools(){
      if(metabotTools)return metabotTools;
      const response=await fetch(METABOT_API+"/api/metabot/tools",{cache:"no-store"});
      if(!response.ok)throw new Error("No se pudo consultar el catálogo de herramientas de MetaBot (HTTP "+response.status+").");
      const data=await response.json();
      metabotTools=Array.isArray(data.tools)?data.tools:[];
      return metabotTools;
    }
    function buildMetaArguments(tool,values){
      const schema=tool.inputSchema||{},props=schema.properties||{},required=schema.required||[];
      const args={},unmapped=[];
      const entries=Object.entries(props);
      const entityKeys=entries.filter(([key,prop])=>/champion|entity|character|player|target|opponent|rival|first|second|left|right|pick|name/i.test(key+" "+(prop.description||"")));
      let entityIndex=0;
      for(const [key,prop] of entries){
        const hint=(key+" "+(prop.description||"")).toLowerCase();
        let value;
        if(/^(game|game_id)$/.test(key.toLowerCase())||/which game/.test(hint))value="league";
        else if(/lang|language|locale/.test(hint))value="es_ES";
        else if(/role|position|lane/.test(hint)){const roleMap={top:"TOP",jungle:"JUNGLE",mid:"MIDDLE",middle:"MIDDLE",bot:"BOTTOM",adc:"BOTTOM",bottom:"BOTTOM",support:"SUPPORT"};value=roleMap[String(values.role||"").toLowerCase()]||values.role;}
        else if(/first|mine|your|own|champion.?a|entity.?a|left|attacker|source/.test(hint))value=values.first;
        else if(/second|enemy|opponent|rival|champion.?b|entity.?b|right|defender|target/.test(hint))value=values.second;
        else if(/champion|entity|character|player|pick|name/.test(hint)){
          value=entityIndex++===0?values.first:values.second;
        }
        if(value!==undefined && (prop.type!=="array" || Array.isArray(value)))args[key]=value;
        else if(required.includes(key))unmapped.push(key);
      }
      if(unmapped.length)throw new Error("MetaBot requiere parámetros que aún no podemos identificar: "+unmapped.join(", ")+".");
      return args;
    }
    function flattenMeta(value){
      if(value==null)return "";
      if(typeof value==="string"||typeof value==="number"||typeof value==="boolean")return String(value);
      if(Array.isArray(value))return value.map(flattenMeta).filter(Boolean).join(" · ");
      if(typeof value==="object")return Object.entries(value).map(([k,v])=>k+": "+flattenMeta(v)).filter(Boolean).join("\\n");
      return "";
    }
    function renderMetaResult(payload,mine,enemy,laneName,laneKey){
      const raw=payload?.result??payload;
      const structured=raw?.structuredContent??raw?.data??raw;
      const textParts=Array.isArray(raw?.content)?raw.content.map(x=>typeof x?.text==="string"?x.text:"").filter(Boolean):[];
      const findField=(obj,key)=>{
        if(!obj||typeof obj!=="object")return null;
        if(Object.prototype.hasOwnProperty.call(obj,key))return obj[key];
        for(const value of Object.values(obj)){const found=findField(value,key);if(found!==null&&found!==undefined)return found;}
        return null;
      };
      let stats=findField(structured,"stats");
      if(!Array.isArray(stats))stats=[];
      if(!stats.length){
        const combined=textParts.join("\n");
        const matches=[...combined.matchAll(/label:\s*([^\n]+)\s*\n\s*value:\s*([^\n]+)/gi)];
        stats=matches.map(match=>({label:match[1].trim(),value:match[2].trim()}));
      }
      const patch=findField(structured,"patch")||"";
      const title=findField(structured,"title")||(" "+mine+" vs "+enemy).trim();
      const footnote=findField(structured,"footnote")||"Estadísticas de enfrentamientos agregadas por MetaBot.GG.";
      const safeStats=stats.filter(item=>item&&typeof item==="object"&&(item.label||item.value)).slice(0,6);
      const statCards=safeStats.map(item=>'<div><strong>'+escapeHTML(item.value??"—")+'</strong><small>'+escapeHTML(item.label??"ESTADÍSTICA")+'</small></div>').join("");
      const firstRate=safeStats.find(item=>/win rate|victorias|victoria/i.test(String(item.label||""))&&new RegExp(mine.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i").test(String(item.label||"")));
      const rateText=String(firstRate?.value||"").replace("%","");
      const rate=Number.parseFloat(rateText);
      const verdict=Number.isFinite(rate)?(rate>51?"FAVORABLE":rate<49?"DESFAVORABLE":"NEUTRAL"):"SIN DATOS";
      const verdictClass=verdict==="FAVORABLE"?"":" "+(verdict==="DESFAVORABLE"?"hard":"even");
      const enemyRateStat=safeStats.find(item=>/win rate|victorias|victoria/i.test(String(item.label||""))&&String(item.label||"").toLowerCase().includes(enemy.toLowerCase()));
      const enemyRate=Number.parseFloat(String(enemyRateStat?.value||"").replace("%",""));
      const winBar=Number.isFinite(rate)&&Number.isFinite(enemyRate)
        ?'<div class="lol-matchup-winbar"><div class="lol-matchup-winbar-heading"><span><b>'+escapeHTML(mine)+'</b><strong>'+rate.toFixed(1)+'%</strong></span><span><b>'+escapeHTML(enemy)+'</b><strong>'+enemyRate.toFixed(1)+'%</strong></span></div><div class="lol-matchup-winbar-track"><i style="width:'+Math.max(0,Math.min(100,rate))+'%"></i></div><small>PORCENTAJE DE VICTORIAS EN ESTE ENFRENTAMIENTO</small></div>'
        :"";
      const heading=laneName.toUpperCase()+" · "+mine+" VS "+enemy;
      matchupResult.innerHTML=
        '<div class="lol-matchup-result-top"><div><span>'+escapeHTML(heading)+'</span><h3>ANÁLISIS DEL <em>ENFRENTAMIENTO</em></h3><p class="lol-matchup-subtitle">'+escapeHTML(title)+'</p></div><div class="lol-matchup-badges"><b class="lol-matchup-verdict'+verdictClass+'">'+verdict+'</b><span class="lol-matchup-live">● METABOT EN VIVO</span></div></div>'+
        (patch?'<div class="lol-matchup-meta">PARCHE '+escapeHTML(patch)+'</div>':'')+
        winBar+
        (statCards?'<div class="lol-matchup-stats">'+statCards+'</div>':'<p class="lol-matchup-empty">MetaBot respondió, pero no entregó estadísticas en un formato que podamos mostrar como tarjetas.</p>')+
        '<section class="lol-matchup-build" id="lol-matchup-build"><div class="lol-matchup-build-heading"><span>RUNAS Y OBJETOS</span><small>BUILD RECOMENDADA PARA '+escapeHTML(mine.toUpperCase())+'</small></div><p class="lol-matchup-build-loading">Cargando runas y objetos actuales…</p></section>'+
        '';
    }
    const metaChampionIds={"Aurelion Sol":"AurelionSol","Cho'Gath":"Chogath","Dr. Mundo":"DrMundo","Jarvan IV":"JarvanIV","Kai'Sa":"Kaisa","Kha'Zix":"Khazix","Kog'Maw":"KogMaw","Lee Sin":"LeeSin","Master Yi":"MasterYi","Miss Fortune":"MissFortune","Nunu & Willump":"Nunu","Rek'Sai":"RekSai","Renata Glasc":"Renata","Tahm Kench":"TahmKench","Twisted Fate":"TwistedFate","Vel'Koz":"Velkoz","Xin Zhao":"XinZhao","Wukong":"MonkeyKing","Bel'Veth":"BelVeth","K'Sante":"KSante","LeBlanc":"Leblanc"};
    const startingItemNames={"Doran's Ring":"Anillo de Doran","Health Potion":"Poción de vida","Doran's Shield":"Escudo de Doran","Doran's Blade":"Espada de Doran","Doran's Bow":"Arco de Doran","Dark Seal":"Sello oscuro","Refillable Potion":"Poción reutilizable","Stealth Ward":"Guardián invisible","Control Ward":"Guardián de control","World Atlas":"Atlas mundial","Gustwalker Hatchling":"Cría Caminabrisas","Mosstomper Seedling":"Cría Musgoso","Scorchclaw Pup":"Cría Garra ígnea","Relic Shield":"Escudo reliquia","Spectral Sickle":"Hoz espectral","Spellthief's Edge":"Borde del ladrón de hechizos","Steel Shoulderguards":"Hombreras de acero"};
    async function getLolalyticsFallback(champion,laneKey,enemy){
      const roles={top:"TOP",jungle:"JUNGLE",mid:"MIDDLE",bot:"BOTTOM",support:"SUPPORT"};
      const role=roles[laneKey]||"MIDDLE";
      const slug=name=>matchupSlug(name);
      const page="https://metabot.gg/en/league/champion/"+encodeURIComponent(slug(champion))+"/matchups/"+encodeURIComponent(slug(enemy))+"?role="+role;
      const empty={startingItems:[],coreItems:Array(6).fill(null),usualCoreItems:[],runes:[],opggSections:{},opggUrl:"https://op.gg/",opggStatus:"unavailable",url:page,source:"",patch:""};
      const cleanMetaName=value=>String(value||"").replace(/\u00a0/g," ").replace(/&amp;/gi,"&").replace(/&#x27;|&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/\s*[–—-]\s*League of Legends\s+(?:item|rune)\s*$/i,"").replace(/\s+/g," ").trim();
      const imageNames=block=>Array.from(String(block||"").matchAll(/Image:\s*([^\r\n]+)/gi),m=>cleanMetaName(m[1])).filter(name=>name&&!/^(image|icon|loading)$/i.test(name)&&!/^https?:/i.test(name)&&!/view reverse matchup|reverse matchup stats|vs\s+(?:akali|yone|annie)\s*-/i.test(name));
      const afterLabel=(source,label,stops=[])=>{
        const lower=source.toLowerCase(),at=lower.indexOf(label.toLowerCase());
        if(at<0)return "";
        const tail=source.slice(at+label.length),positions=stops.map(stop=>tail.toLowerCase().indexOf(stop.toLowerCase())).filter(i=>i>=0);
        return tail.slice(0,positions.length?Math.min(...positions):tail.length);
      };
      const opggTitles=[
        ["startingItems",["Objetos iniciales","Starting items","Starting Items"],["Botas","Boots","Builds principales","Core build","Cuarto objeto","4th item"]],
        ["boots",["Botas","Boots"],["Builds principales","Core build","Cuarto objeto","4th item"]],
        ["mainBuilds",["Builds principales","Core build","Main build","Core builds"],["Cuarto objeto","4th item","Quinto objeto","5th item","Sexto objeto","6th item"]],
        ["fourth",["Cuarto objeto","4th item","Fourth item"],["Quinto objeto","5th item","Fifth item"]],
        ["fifth",["Quinto objeto","5th item","Fifth item"],["Sexto objeto","6th item","Sixth item"]],
        ["sixth",["Sexto objeto","6th item","Sixth item"],[]]
      ];
      const parseOpggSections=source=>{
        const limits={startingItems:3,boots:5,mainBuilds:6,fourth:5,fifth:5,sixth:6};
        const sections={};
        for(const [key,labels,stops] of opggTitles){
          let block="";
          for(const label of labels){block=afterLabel(source,label,stops);if(block)break;}
          const records=[];
          let pending=[],statBuffer="";
          const flush=()=>{
            if(!pending.length)return;
            const percentages=[...statBuffer.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s*%/g)].map(m=>Number(m[1].replace(",",".")));
            const gamesMatch=statBuffer.match(/([\d,.]+)\s*(?:games|partidas|matches|partidas jugadas)/i);
            const games=gamesMatch?Number(gamesMatch[1].replace(/[,.](?=\d{3}\b)/g,"").replace(",", ".")):0;
            const labeled=statBuffer.match(/(?:win\s*rate|victorias|porcentaje de victorias)[^\d]{0,30}(\d{1,3}(?:[.,]\d+)?)\s*%/i);
            const winRate=labeled?Number(labeled[1].replace(",",".")):percentages.length>=2?percentages[percentages.length-1]:null;
            const names=[...new Set(pending)].filter(name=>{
              const normalized=normalizeLolItemName(name);
              return lolItemCatalog.has(normalized)||matchupItemAliases[normalized];
            });
            if(names.length&&winRate!==null&&winRate>=0&&winRate<=100)records.push({items:names,winRate,games});
            pending=[];statBuffer="";
          };
          const chunks=block.split(/(?=Image:\s*)/i).filter(Boolean);
          for(const chunk of chunks){
            const imageMatch=chunk.match(/^Image:\s*([^\r\n]+)/i);
            if(imageMatch){
              if(pending.length&&/(?:win\s*rate|victorias|porcentaje de victorias)/i.test(statBuffer))flush();
              const name=cleanMetaName(imageMatch[1]);
              if(name&&!/^(image|icon|loading)$/i.test(name)&&!/^https?:/i.test(name))pending.push(name);
              statBuffer+=" "+chunk.replace(/^Image:\s*[^\r\n]+/i," ");
            }else statBuffer+=" "+chunk;
            const hasWinLabel=/(?:win\s*rate|victorias|porcentaje de victorias)/i.test(statBuffer);
            const percentages=[...statBuffer.matchAll(/\d{1,3}(?:[.,]\d+)?\s*%/g)].length;
            if((hasWinLabel||percentages>=2)&&/(?:games|partidas|matches)/i.test(statBuffer))flush();
          }
          if(pending.length)flush();
          records.sort((a,b)=>b.winRate-a.winRate||b.games-a.games);
          const best=records[0];
          sections[key]=best?best.items.slice(0,limits[key]||6).map(name=>({
            name,
            ...(best.items.length===1?{winRate:best.winRate,games:best.games}:{})
          })):[];
        }
        return sections;
      };
      try{
        const workerUrl=new URL("https://rustlogix-lol-api.gnavapalma1.workers.dev/api/lol/build");
        workerUrl.searchParams.set("champion",champion);workerUrl.searchParams.set("enemy",enemy);
        workerUrl.searchParams.set("lane",({TOP:"top",JUNGLE:"jungle",MIDDLE:"middle",BOTTOM:"bottom",SUPPORT:"support"})[role]);
        const response=await fetchWithTimeout(workerUrl.toString(),20000);
        if(!response.ok)throw new Error("Worker respondió HTTP "+response.status);
        const responseData=await response.json(),pageText=responseData.metaBotText||"",opggText=responseData.opggText||"";
        const opggSections=parseOpggSections(opggText);
        let startingItems=[],coreItems=Array(6).fill(null),usualCoreItems=[],runes=[];
        if(pageText.length>=300){
          const changesLabel="What "+champion+" Changes Against "+enemy,buildLabel="Best "+champion+" Build vs "+enemy,runesLabel="Best "+champion+" Runes vs "+enemy;
          const changesBlock=afterLabel(pageText,changesLabel,[buildLabel]),buildBlock=afterLabel(pageText,buildLabel,[runesLabel]),runesBlock=afterLabel(pageText,runesLabel,["See this matchup","MetaBot Desktop","Plan your"]);
          const startChoices=[];const startRegex=/Starting items/gi;let startMatch;
          while((startMatch=startRegex.exec(changesBlock))){
            const previousStart=changesBlock.toLowerCase().lastIndexOf("starting items",startMatch.index-1);
            const segmentStart=previousStart>=0?previousStart+"Starting items".length:0;
            const images=imageNames(changesBlock.slice(segmentStart,startMatch.index)),after=changesBlock.slice(startMatch.index,startMatch.index+260);
            const rateMatch=after.match(new RegExp("vs\\s+"+enemy+"\\s+([\\d.]+)\\s*%","i"));
            if(images.length)startChoices.push({items:images,rate:rateMatch?Number(rateMatch[1]):0});
          }
          const bestStart=startChoices.sort((x,y)=>y.rate-x.rate)[0];startingItems=(bestStart?.items||[]).map(name=>({name}));
          const usualBuild=afterLabel(buildBlock,"Usual "+champion+" build",["Against "+enemy]);
          usualCoreItems=imageNames(usualBuild).slice(0,6).map(name=>({name}));
          const againstBuild=afterLabel(buildBlock,"Against "+enemy,["Limited sample","Builds are ranked"]);
          imageNames(againstBuild).slice(0,6).forEach((name,index)=>coreItems[index]={name});
          const againstRunes=afterLabel(runesBlock,"Against "+enemy,["See this matchup","MetaBot Desktop"]);
          runes=imageNames(againstRunes).slice(0,9).map(name=>({name}));
        }
        const patchMatch=pageText.match(/\bPatch\s*[:：]?\s*(?:\n\s*)?(\d{2}\.\d{1,2})\b/i);
        return {startingItems,coreItems,usualCoreItems,runes,opggSections,opggUrl:responseData.sources?.opgg||"https://op.gg/",opggStatus:responseData.opggStatus||"unavailable",url:page,source:pageText.length>=300?"MetaBot · datos del enfrentamiento":"",patch:patchMatch?.[1]||"parche actual"};
      }catch(error){
        console.warn("No se pudieron consultar las fuentes de la build:",champion,enemy,laneKey,error);
        return {...empty,error:String(error?.message||error)};
      }
    }
    async function getMetaStartingItems(champion,laneKey){
      const role={top:"TOP",jungle:"JUNGLE",mid:"MIDDLE",bot:"BOTTOM",support:"SUPPORT"}[laneKey]||"MIDDLE";
      const championId=metaChampionIds[champion]||champion.replace(/[^A-Za-z0-9]/g,"");
      const page="https://metabot.gg/en/league/champion/"+encodeURIComponent(championId)+"/build?role="+role;
      try{
        const readerUrl="https://r.jina.ai/https://metabot.gg/en/league/champion/"+encodeURIComponent(championId)+"/build?role="+role;
        const response=await fetch(readerUrl,{cache:"no-store"});
        if(!response.ok)throw new Error("MetaBot respondió HTTP "+response.status);
        const markdown=await response.text();
        const sectionMatch=markdown.match(/#{2,6}\s*Starting\s+items([\s\S]*?)(?=\n#{2,6}\s|$)/i);
        const section=sectionMatch?.[1]||"";
        const sectionLines=section.split("\n").map(value=>value.trim()).filter(Boolean);
        const allLines=markdown.split("\n").map(value=>value.trim()).filter(Boolean);
        const candidates=[...sectionLines,...allLines].filter(value=>Object.keys(startingItemNames).some(name=>value.toLowerCase().includes(name.toLowerCase())));
        for(const line of candidates){
          const lowerLine=line.toLowerCase();
          const found=Object.keys(startingItemNames).filter(name=>lowerLine.includes(name.toLowerCase()));
          if(!found.length)continue;
          const items=found.map(name=>startingItemNames[name]);
          const potionMatch=line.match(/Health\s+Potion[^\n|]*?(?:×|x)\s*(\d+)/i);
          if(potionMatch){
            const index=items.indexOf("Poción de vida");
            if(index>=0)items[index]+=" ×"+potionMatch[1];
          }
          return {items:[...new Set(items)],url:page,source:"MetaBot · datos de partidas clasificatorias"};
        }
        throw new Error("MetaBot no publicó una lista de objetos iniciales legible para esta línea.");
      }catch(error){
        console.warn("No se pudieron obtener los objetos iniciales de MetaBot:",champion,laneKey,error);
      }
      return {items:[],url:page,source:""};
    }
    let lolItemCatalogPromise=null;
    let lolItemCatalog=new Map();
    let lolItemEnglishToSpanish=new Map();
    function normalizeLolItemName(value){
      return String(value||"").replace(/\s*[×x]\s*\d+\s*$/i,"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    }
    async function loadLolItemCatalog(){
      if(lolItemCatalogPromise)return lolItemCatalogPromise;
      lolItemCatalogPromise=(async()=>{
        /* LoLalytics publica nombres ingleses; los traducimos con el mismo ID oficial de Data Dragon. */
        const locales=["es_ES","es_MX","en_US"];
        const results=await Promise.all(locales.map(async locale=>{
          const response=await fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/"+locale+"/item.json",{cache:"force-cache"});
          if(!response.ok)throw new Error("No se pudo cargar el catálogo de objetos "+locale);
          return {locale,payload:await response.json()};
        }));
        const spanishById=new Map();
        for(const result of results.filter(x=>x.locale!=="en_US")){
          for(const [id,item] of Object.entries(result.payload.data||{})){
            const key=normalizeLolItemName(item.name);
            if(key&&!lolItemCatalog.has(key))lolItemCatalog.set(key,{id,image:item.image?.full||id+".png"});
            if(!spanishById.has(id))spanishById.set(id,item.name);
          }
        }
        const english=results.find(x=>x.locale==="en_US")?.payload;
        for(const [id,item] of Object.entries(english?.data||{})){
          const key=normalizeLolItemName(item.name);
          const spanish=spanishById.get(id);
          if(key&&spanish)lolItemEnglishToSpanish.set(key,spanish);
        }
        return lolItemCatalog;
      })().catch(error=>{lolItemCatalogPromise=null;throw error;});
      return lolItemCatalogPromise;
    }
    /* Claves normalizadas: sin espacios, tildes ni signos. */
    const matchupItemAliases={
      "anillodedoran":"1054.png",
      "selloscuro":"1082.png",
      "pociondevida":"2003.png",
      "guardianinvisible":"3340.png",
      "botasdehechicero":"3020.png",
      "botasdellanzahechizos":"3020.png",
      "llamasombria":"4645.png",
      "malignidad":"6655.png",
      "sombreromortalderabadon":"3089.png",
      "sobrecargatormentosa":"4646.png",
      "sablepistolahextech":"3146.png",
      "robaalmasdemejai":"3041.png",
      "bastondelvacio":"3135.png",
      "cintomisilhextech":"3152.png"
    };
    const matchupRuneAliases={
      "adaptiveforceoffense":"perk-images/StatMods/StatModsAdaptiveForceIcon.png",
      "adaptiveforceflex":"perk-images/StatMods/StatModsAdaptiveForceIcon.png",
      "healthscalingdefense":"perk-images/StatMods/StatModsHealthScalingIcon.png",
      "electrocutar":"perk-images/Styles/Domination/Electrocute/Electrocute.png",
      "golpebajo":"perk-images/Styles/Domination/CheapShot/CheapShot.png",
      "impactorepentino":"perk-images/Styles/Domination/SuddenImpact/SuddenImpact.png",
      "recuerdomacabro":"perk-images/Styles/Domination/GrislyMementos/GrislyMementos.png",
      "cazadordefinitivo":"perk-images/Styles/Domination/UltimateHunter/UltimateHunter.png",
      "cazadorincesante":"perk-images/Styles/Domination/RelentlessHunter/RelentlessHunter.png",
      "sobrecrecimiento":"perk-images/Styles/Resolve/Overgrowth/Overgrowth.png",
      "fuerzasrenovadas":"perk-images/Styles/Resolve/SecondWind/SecondWind.png",
      "concentracionabsoluta":"perk-images/Styles/Sorcery/AbsoluteFocus/AbsoluteFocus.png",
      "arcanologoaxiomatico":"perk-images/Styles/Sorcery/AxiomArcanist/AxiomArcanist.png"
    };
    let lolRuneCatalogPromise=null;
    let lolRuneCatalog=new Map();
    let lolRuneEnglishToSpanish=new Map();
    let lolRunePathByRune=new Map();
    async function loadLolRuneCatalog(){
      if(lolRuneCatalogPromise)return lolRuneCatalogPromise;
      lolRuneCatalogPromise=(async()=>{
        const locales=["es_ES","es_MX","en_US"];
        const catalogs=await Promise.all(locales.map(async locale=>{
          const response=await fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/"+locale+"/runesReforged.json",{cache:"force-cache"});
          if(!response.ok)throw new Error("No se pudo cargar el catálogo de runas "+locale);
          return {locale,groups:await response.json()};
        }));
        const spanishById=new Map();
        for(const catalog of catalogs.filter(entry=>entry.locale!=="en_US")){
          for(const group of catalog.groups||[]){
            for(const rune of (group.slots||[]).flatMap(slot=>slot.runes||[])){
              if(rune.id!=null&&!spanishById.has(String(rune.id)))spanishById.set(String(rune.id),rune.name);
              const key=normalizeLolItemName(rune.name);
              if(key&&rune.icon)lolRuneCatalog.set(key,rune.icon);
              if(key)lolRunePathByRune.set(key,{name:group.name,icon:group.icon});
            }
          }
        }
        const spanishPathsById=new Map();
        for(const catalog of catalogs.filter(entry=>entry.locale!=="en_US")){
          for(const group of catalog.groups||[]){
            if(group.id!=null&&!spanishPathsById.has(String(group.id))){
              spanishPathsById.set(String(group.id),{name:group.name,icon:group.icon});
            }
          }
        }
        const english=catalogs.find(entry=>entry.locale==="en_US");
        for(const group of english?.groups||[]){
          const localizedPath=spanishPathsById.get(String(group.id));
          for(const rune of (group.slots||[]).flatMap(slot=>slot.runes||[])){
            const key=normalizeLolItemName(rune.name);
            if(key&&rune.icon)lolRuneCatalog.set(key,rune.icon);
            const spanish=spanishById.get(String(rune.id));
            if(key&&spanish)lolRuneEnglishToSpanish.set(key,spanish);
            if(key&&localizedPath)lolRunePathByRune.set(key,localizedPath);
          }
        }
        return lolRuneCatalog;
      })().catch(error=>{lolRuneCatalogPromise=null;throw error;});
      return lolRuneCatalogPromise;
    }
    function matchupRuneHtml(item,index){
      const sourceName=typeof item==="string"?item:item?.name||item?.label||"Runa";
      const normalized=normalizeLolItemName(sourceName);
      const statShardNames={
        adaptiveforceoffense:"Fuerza adaptable (ofensiva)",
        adaptiveforceflex:"Fuerza adaptable (flexible)",
        healthscalingdefense:"Vida progresiva (defensiva)"
      };
      const name=statShardNames[normalized]||lolRuneEnglishToSpanish.get(normalized)||sourceName;
      const explicit=typeof item?.imageUrl==="string"&&/^https:\/\//i.test(item.imageUrl)?item.imageUrl:"";
      const runePath=lolRuneCatalog.get(normalized)||matchupRuneAliases[normalized];
      const imageUrl=explicit||(runePath?"https://ddragon.leagueoflegends.com/cdn/img/"+runePath:"");
      const image=imageUrl?'<img class="lol-matchup-item-icon" src="'+escapeHTML(imageUrl)+'" alt="" loading="lazy">':'<span class="lol-matchup-item-icon lol-matchup-item-placeholder" aria-hidden="true"></span>';
      return '<li class="lol-matchup-item-row"><span class="lol-matchup-item-order">'+String(index+1).padStart(2,"0")+'</span>'+image+'<span class="lol-matchup-item-name">'+escapeHTML(name)+'</span></li>';
    }
    function matchupRunesHtml(runes){
      const items=Array.isArray(runes)?runes.slice(0,9):[];
      if(!items.length)return '<p class="lol-matchup-build-muted">MetaBot no publicó runas verificables para este enfrentamiento.</p>';
      const getPath=item=>{
        const name=typeof item==="string"?item:item?.name||item?.label||"";
        return lolRunePathByRune.get(normalizeLolItemName(name))||null;
      };
      const pathHeading=(item,fallback)=>{
        const path=getPath(item);
        if(!path)return '<div class="lol-matchup-rune-path"><span>'+fallback+'</span></div>';
        const icon=path.icon?'https://ddragon.leagueoflegends.com/cdn/img/'+path.icon:'';
        return '<div class="lol-matchup-rune-path">'+(icon?'<img src="'+escapeHTML(icon)+'" alt="" loading="lazy">':'')+'<span>'+escapeHTML(path.name||fallback)+'</span></div>';
      };
      const group=(label,subset,offset,pathItem)=>{
        if(!subset.length)return '';
        const rows=subset.map((item,index)=>matchupRuneHtml(item,index+offset)).join('');
        return '<div class="lol-matchup-rune-group"><div class="lol-matchup-rune-group-heading"><b>'+label+'</b>'+(pathItem?pathHeading(pathItem,label):'')+'</div><ul class="lol-matchup-item-list">'+rows+'</ul></div>';
      };
      if(items.length<4){
        return '<article class="lol-matchup-build-card lol-matchup-runes"><h4>RUNAS PUBLICADAS</h4><ul class="lol-matchup-item-list">'+items.map((item,index)=>matchupRuneHtml(item,index)).join('')+'</ul><p class="lol-matchup-build-muted">La fuente entregó un conjunto incompleto; no completamos las runas que faltan.</p></article>';
      }
      const primary=items.slice(0,4),secondary=items.slice(4,6),shards=items.slice(6,9);
      const primaryCard=group('RAMA PRINCIPAL',primary,0,primary[0]);
      const secondaryCard=group('RAMA SECUNDARIA',secondary,4,secondary[0]);
      const shardsCard=group('FRAGMENTOS',shards,6,null);
      const complete=items.length===9;
      return '<article class="lol-matchup-build-card lol-matchup-runes"><div class="lol-matchup-card-kicker">METABOT · '+(complete?'CONFIGURACIÓN COMPLETA':'DATOS PUBLICADOS')+'</div><h4>RUNAS RECOMENDADAS</h4><div class="lol-matchup-rune-groups">'+primaryCard+secondaryCard+shardsCard+'</div>'+(complete?'':'<p class="lol-matchup-build-muted">La fuente no entregó los 9 elementos. Solo mostramos los datos disponibles.</p>')+'</article>';
    }
    function matchupBuildItemHtml(item,index){
      const sourceName=typeof item==="string"?item:item?.name||item?.label||"Objeto";
      const normalizedSource=normalizeLolItemName(sourceName);
      const name=lolItemEnglishToSpanish.get(normalizedSource)||sourceName;
      const explicit=typeof item?.imageUrl==="string"&&/^https:\/\//i.test(item.imageUrl)?item.imageUrl:"";
      const normalizedName=normalizeLolItemName(name);
      const catalogItem=lolItemCatalog.get(normalizedName);
      const aliasImage=matchupItemAliases[normalizedName];
      const imageFile=catalogItem?.image||aliasImage;
      const imageUrl=explicit||(imageFile?"https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/"+encodeURIComponent(imageFile):"");
      const image=imageUrl?'<img class="lol-matchup-item-icon" src="'+escapeHTML(imageUrl)+'" alt="" loading="lazy">':'<span class="lol-matchup-item-icon lol-matchup-item-placeholder" aria-hidden="true"></span>';
      const details=typeof item==="object"&&item?[
        item.subtitle?'<small>'+escapeHTML(item.subtitle)+'</small>':"",
        item.tier?'<small>'+escapeHTML(item.tier)+'</small>':""
      ].join(""):"";
      return '<li class="lol-matchup-item-row"><span class="lol-matchup-item-order">'+String(index+1).padStart(2,"0")+'</span>'+image+'<span class="lol-matchup-item-name">'+escapeHTML(name)+'</span>'+details+'</li>';
    }
    function renderMatchupBuild(payload,champion,backupBuild,preferBackup){
      const raw=payload?.result??payload;
      let data=raw?.structuredContent??raw?.data??raw;
      if(!data||typeof data!=="object"||Array.isArray(data)){
        const content=Array.isArray(raw?.content)?raw.content.map(x=>x?.text||"").join("\\n"):"";
        try{data=JSON.parse(content)}catch{data={description:content}}
      }
      const sections=Array.isArray(data?.sections)?data.sections:[];
      const entries=Array.isArray(data?.entries)?data.entries:[];
      const stats=Array.isArray(data?.stats)?data.stats:[];
      const startingKeys=["startingItems","starting_items","startItems","start_items"];
      const startingItems=startingKeys.map(key=>data?.[key]).find(Array.isArray)||[];
      const sectionHtml=sections.map(section=>{
        const originalTitle=String(section?.title||section?.name||section?.label||"RECOMENDACIONES");
        const key=originalTitle.toLowerCase().trim();
        const isStarting=/starting|start items|inicio|inicial/.test(key);
        const isCore=/core|main items|main build|objetos principales/.test(key);
        const isRunes=/runes|rune|runas/.test(key);
        const title=isStarting?"OBJETOS INICIALES":isCore?"OBJETOS PRINCIPALES":isRunes?"RUNAS":originalTitle;
        const rawItems=Array.isArray(section?.items)?section.items:Array.isArray(section?.entries)?section.entries:[];
        const items=isCore?Array.from({length:6},(_,index)=>preferBackup?(backupBuild?.coreItems?.[index]||rawItems[index]||null):(rawItems[index]||backupBuild?.coreItems?.[index]||null)):rawItems;
        const note=isStarting?"Compra estos objetos al comenzar la partida.":isCore?"Son los objetos que irás completando durante la partida. La build puede incluir hasta 6 objetos en el inventario.": "";
        const cardClass=isRunes?"lol-matchup-build-card lol-matchup-runes":isCore?"lol-matchup-build-card lol-matchup-core":"lol-matchup-build-card";
        const itemList=isCore
          ?'<ul class="lol-matchup-item-list">'+Array.from({length:6},(_,index)=>items[index]?matchupBuildItemHtml(items[index],index):'<li class="lol-matchup-item-row lol-matchup-item-missing"><span class="lol-matchup-item-order">'+String(index+1).padStart(2,"0")+'</span><span class="lol-matchup-item-icon lol-matchup-item-placeholder" aria-hidden="true"></span><span class="lol-matchup-item-name">Sin objeto publicado</span></li>').join("")+'</ul>'+(items.filter(Boolean).length<6?'<p class="lol-matchup-build-muted">Solo hay '+items.filter(Boolean).length+' recomendaciones verificadas de 6. No añadimos objetos sin datos.</p>':"")
          :items.length?'<ul class="lol-matchup-item-list">'+items.map((item,index)=>isRunes?matchupRuneHtml(item,index):matchupBuildItemHtml(item,index)).join("")+'</ul>':'<p class="lol-matchup-build-muted">Sin datos publicados.</p>';
        const runeNote=isRunes&&items.length>0&&items.length<6?'<p class="lol-matchup-build-muted">MetaBot solo ha publicado '+items.length+' elecciones de runa. La configuración está incompleta; no añadimos runas por nuestra cuenta.</p>':"";
        return '<article class="'+cardClass+'"><div class="lol-matchup-card-kicker">'+(isRunes?"CONFIGURACIÓN RECOMENDADA":isCore?"PROGRESIÓN DE COMPRA":"PREPARACIÓN")+'</div><h4>'+escapeHTML(title)+'</h4>'+(note?'<p class="lol-matchup-build-muted">'+note+'</p>':"")+itemList+runeNote+'</article>';
      }).join("");
      const hasCoreSection=sections.some(section=>/core|main items|main build|objetos principales/i.test(String(section?.title||section?.name||section?.label||"")));
      const backupItems=Array.from({length:6},(_,index)=>backupBuild?.coreItems?.[index]||null);
      const extraCoreHtml=!hasCoreSection&&backupItems.some(Boolean)
        ?'<article class="lol-matchup-build-card lol-matchup-core"><div class="lol-matchup-card-kicker">PROGRESIÓN DE COMPRA · LOLALYTICS</div><h4>OBJETOS PRINCIPALES</h4><p class="lol-matchup-build-muted">Build del enfrentamiento. Orden estadístico de compra; los espacios sin datos quedan vacíos.</p><ul class="lol-matchup-item-list">'+backupItems.map((item,index)=>item?matchupBuildItemHtml(item,index):'<li class="lol-matchup-item-row lol-matchup-item-missing"><span class="lol-matchup-item-order">'+String(index+1).padStart(2,"0")+'</span><span class="lol-matchup-item-icon lol-matchup-item-placeholder" aria-hidden="true"></span><span class="lol-matchup-item-name">Sin objeto publicado</span></li>').join("")+'</ul></article>'
        :"";
      const startingHtml=startingItems.length?'<article class="lol-matchup-build-card lol-starting-items"><h4>OBJETOS INICIALES</h4><p class="lol-matchup-build-muted">Compra estos objetos al comenzar la partida.</p><ul>'+startingItems.map(item=>'<li>'+escapeHTML(typeof item==="string"?item:item?.name||JSON.stringify(item))+'</li>').join("")+'</ul></article>':"";
      const entryHtml=entries.map((entry,index)=>{
        const image=typeof entry?.imageUrl==="string"&&entry.imageUrl.startsWith("https://")?'<img src="'+escapeHTML(entry.imageUrl)+'" alt="" loading="lazy">':"";
        const itemStats=Array.isArray(entry?.stats)?entry.stats:[];
        return '<article class="lol-matchup-build-item">'+image+'<div><b>'+((index+1)+'. '+escapeHTML(entry?.name||"Objeto"))+'</b>'+(entry?.subtitle?'<p>'+escapeHTML(entry.subtitle)+'</p>':"")+(entry?.tier?'<small>'+escapeHTML(entry.tier)+'</small>':"")+(itemStats.length?'<p>'+itemStats.map(x=>escapeHTML((x.label||"")+" "+(x.value||""))).join(" · ")+'</p>':"")+'</div></article>';
      }).join("");
      const statsHtml=stats.length?'<div class="lol-matchup-build-stats">'+stats.map(x=>'<div><b>'+escapeHTML(x.value??"—")+'</b><small>'+escapeHTML(x.label??"")+'</small></div>').join("")+'</div>':"";
      const content=startingHtml+sectionHtml+extraCoreHtml+entryHtml;
      return content||'<p class="lol-matchup-build-muted">MetaBot no entregó una build estructurada para este campeón.</p>';
    }
    async function loadMatchupBuild(champion,laneKey,enemy){
      const current=document.querySelector("#lol-matchup-build");
      if(!current)return;
      const heading="BUILD DE "+champion.toUpperCase()+" VS "+enemy.toUpperCase();
      current.innerHTML='<div class="lol-matchup-build-heading"><span>RUNAS Y OBJETOS</span><small>'+escapeHTML(heading)+'</small></div><p class="lol-matchup-build-muted">Consultando las runas del enfrentamiento y los objetos de OP.GG…</p>';
      try{
        // Cargar los catálogos oficiales para traducir y mostrar los iconos.
        await Promise.all([
          loadLolItemCatalog().catch(error=>{console.warn("Catálogo de objetos:",error);return lolItemCatalog;}),
          loadLolRuneCatalog().catch(error=>{console.warn("Catálogo de runas:",error);return lolRuneCatalog;})
        ]);
        const [build,countersHtml]=await Promise.all([
          getLolalyticsFallback(champion,laneKey,enemy),
          loadMatchupOpggCounters(champion,laneKey).catch(error=>{
            console.warn("OP.GG matchup counters:",error);
            return '<section class="lol-matchup-counters"><div class="lol-opgg-counter-heading"><span>CONTADORES DE '+escapeHTML(champion.toUpperCase())+' · OP.GG</span></div><p class="lol-matchup-build-muted">'+escapeHTML(error.message||"No se pudieron cargar los contadores.")+'</p></section>';
          })
        ]);
        const runeCard=matchupRunesHtml(build.runes||[]);
        const opggSections=build.opggSections||{};
        const startingItems=Array.isArray(opggSections.startingItems)?opggSections.startingItems:[];
        const startingRows=startingItems.map((item,index)=>matchupBuildItemHtml(item,index)).join("");
        // Mantener la progresión de OP.GG sin repetir objetos iniciales ni objetos de otras secciones.
        const seenBuildItems=new Set(startingItems.map(item=>normalizeLolItemName(typeof item==="string"?item:item?.name||"")));
        const orderedCandidates=[
          ...(Array.isArray(opggSections.boots)?opggSections.boots:[]),
          ...(Array.isArray(opggSections.mainBuilds)?opggSections.mainBuilds:[]),
          ...(Array.isArray(opggSections.fourth)?opggSections.fourth:[]),
          ...(Array.isArray(opggSections.fifth)?opggSections.fifth:[]),
          ...(Array.isArray(opggSections.sixth)?opggSections.sixth:[])
        ];
        const orderedItems=[];
        for(const item of orderedCandidates){
          const name=typeof item==="string"?item:item?.name||"";
          const key=normalizeLolItemName(name);
          if(!key||seenBuildItems.has(key))continue;
          seenBuildItems.add(key);
          orderedItems.push(item);
          if(orderedItems.length===6)break;
        }
        const orderedRows=orderedItems.map((item,index)=>{
          const itemMarkup=matchupBuildItemHtml(item,0)
            .replace('<li class="lol-matchup-item-row"><span class="lol-matchup-item-order">01</span>',"")
            .replace("</li>","");
          return '<li class="lol-matchup-item-row lol-matchup-ordered-step"><span class="lol-matchup-item-order">'+String(index+1).padStart(2,"0")+'</span><span class="lol-matchup-step-items">'+itemMarkup+'</span></li>';
        }).join("");
        const hasOpggItems=startingRows.length>0||orderedRows.length>0;
        const startingCard=startingRows
          ?'<article class="lol-matchup-build-card"><div class="lol-matchup-card-kicker">OP.GG · '+escapeHTML(enemy.toUpperCase())+'</div><h4>OBJETOS INICIALES</h4><ul class="lol-matchup-item-list">'+startingRows+'</ul></article>'
          :'';
        const orderCard=orderedRows
          ?'<article class="lol-matchup-build-card"><div class="lol-matchup-card-kicker">OP.GG · '+escapeHTML(enemy.toUpperCase())+'</div><h4>BUILD · ORDEN DE COMPRA</h4><ul class="lol-matchup-item-list">'+orderedRows+'</ul></article>'
          :'';
        current.innerHTML=
          '<div class="lol-matchup-build-heading"><span>RUNAS Y OBJETOS</span><small>'+escapeHTML(heading)+'</small></div>'+
          countersHtml+
          runeCard+
          (hasOpggItems?startingCard+orderCard:'<p class="lol-matchup-build-muted">OP.GG no entregó objetos legibles para este enfrentamiento.</p>');
      }catch(error){
        console.error("Error leyendo la build de OP.GG:",error);
        current.innerHTML='<div class="lol-matchup-build-heading"><span>RUNAS Y OBJETOS</span><small>'+escapeHTML(heading)+'</small></div><p class="lol-matchup-build-muted">No se pudo completar la consulta de runas y objetos.</p>';
      }
    }
    async function compareMatchup(){
      if(!matchupResult||!matchupMine||!matchupEnemy||!matchupLane)return;
      const laneKey=matchupLane.value,mine=matchupMine.value,enemy=matchupEnemy.value;
      const laneName=laneLabels[laneKey]||"Línea";
      if(!mine||!enemy){matchupResult.innerHTML="<p>Selecciona los dos campeones.</p>";return;}
      if(mine===enemy){matchupResult.innerHTML="<p>Selecciona dos campeones distintos para comparar.</p>";return;}
      matchupResult.innerHTML='<p class="news-empty">Consultando estadísticas actuales en MetaBot.GG…</p>';
      if(matchupButton)matchupButton.disabled=true;
      try{
        const tools=await getMetaTools();
        const tool=tools.find(item=>item.name==="compare_game_entities");
        if(!tool)throw new Error("MetaBot no ofrece la herramienta de comparación en este momento.");
        const args={game:"league",entity_a:mine,entity_b:enemy,lang:"es_ES"};
        const response=await fetch(METABOT_API+"/api/metabot/call",{
          method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({name:tool.name,arguments:args})
        });
        const payload=await response.json();
        if(!response.ok)throw new Error(payload.error||"MetaBot no pudo completar la comparación.");
        renderMetaResult(payload,mine,enemy,laneName,laneKey);
        loadMatchupBuild(mine,laneKey,enemy);
      }catch(error){
        console.error("RustLogix / MetaBot matchup:",error);
        matchupResult.innerHTML='<p class="news-empty">'+escapeHTML(error.message||"No se pudo consultar MetaBot.")+'</p><p>La API de RustLogix está activa, pero necesitamos ajustar los parámetros de esta consulta según el esquema real de MetaBot.</p>';
      }finally{if(matchupButton)matchupButton.disabled=false;}
    }
    fillMatchupSelects();
    matchupButton?.addEventListener("click",compareMatchup);
    matchupLane?.addEventListener("change",compareMatchup);
    matchupMine?.addEventListener("change",compareMatchup);
    matchupEnemy?.addEventListener("change",compareMatchup);
    compareMatchup();
    function render(){
      const shown=champions.filter(ch=>(lane==="all"||ch.lanes.includes(lane))&&(normalize(ch.name).includes(normalize(query))||normalize(ch.nameEs).includes(normalize(query)))).sort((a,b)=>a.name.localeCompare(b.name,"es"));
      status.textContent=shown.length+" CAMPEONES · "+(lane==="all"?"TODAS LAS POSICIONES":laneNames[lane]);
      grid.innerHTML=shown.length?shown.map(ch=>'<button class="lol-champion-card" type="button" data-champion="'+escapeHTML(ch.id)+'"><img src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/'+encodeURIComponent(ch.id)+'.png" alt="" loading="lazy"><span class="lol-champion-card-name">'+escapeHTML(ch.nameEs)+'</span><small>'+ch.lanes.map(x=>laneNames[x]).join(" · ")+'</small></button>').join(""):'<p class="news-empty">No encontramos campeones con esa búsqueda.</p>';
    }
    filters.forEach(btn=>btn.addEventListener("click",()=>{lane=btn.dataset.lane;filters.forEach(x=>x.classList.toggle("active",x===btn));render();}));
    search?.addEventListener("input",()=>{query=search.value;render();});
    grid.addEventListener("click",async event=>{
      const card=event.target.closest("[data-champion]");if(!card)return;
      const ch=champions.find(x=>x.id===card.dataset.champion);if(!ch)return;
      document.querySelector("#lol-modal-image").src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/"+encodeURIComponent(ch.id)+".png";
      document.querySelector("#lol-modal-image").alt=ch.name;
      document.querySelector("#lol-modal-name").textContent=ch.nameEs;
      document.querySelector("#lol-modal-title").textContent=ch.titleEs;
      document.querySelector("#lol-modal-roles").textContent=ch.lanes.map(x=>laneNames[x]).join(" / ")||"CAMPEÓN";
      document.querySelector("#lol-modal-description").textContent=ch.blurbEs||ch.tags.join(" · ");
      const guide=modal.querySelector(".lol-modal-note");
      guide.classList.remove("lol-akali-guide");
      const guideRoleCodes={top:"TOP",jungle:"JUNGLE",mid:"MIDDLE",bot:"BOTTOM",support:"SUPPORT"};
      const guideRoleNames={top:"TOP",jungle:"JUNGLA",mid:"MEDIO",bot:"ADC",support:"SOPORTE"};
      const guideSlug=matchupSlug(ch.name);
      const availableGuideRoles=["top","jungle","mid","bot","support"];
      let selectedGuideRole=availableGuideRoles[0]||"mid";
      const guideUrl=role=>"https://metabot.gg/es_ES/league/champion/"+encodeURIComponent(guideSlug)+"/build?role="+guideRoleCodes[role];
      guide.innerHTML=`
        <div class="lol-guide-heading"><span>GUÍA DE CAMPEÓN</span><b>BUILD / RUNAS · METABOT.GG · COUNTERS · OP.GG</b></div>
        <div class="lol-guide-position"><label for="lol-guide-role">POSICIÓN</label><select id="lol-guide-role">${availableGuideRoles.map(role=>'<option value="'+role+'">'+guideRoleNames[role]+'</option>').join("")}</select></div>
        <section class="lol-guide-block"><h4>RUNAS, HECHIZOS Y BUILD</h4><div class="lol-guide-live" id="lol-guide-build"><p>Consultando build estadística…</p></div></section>
        <section class="lol-guide-block"><h4>ORDEN DE HABILIDADES</h4><div class="lol-champion-abilities"><p>Cargando habilidades oficiales en español…</p></div><div class="lol-guide-live" id="lol-guide-skills"><p>El orden estadístico se mostrará si MetaBot lo incluye en la build.</p></div></section>
        <section class="lol-guide-block"><h4>CONTADORES Y MATCHUPS</h4><div class="lol-guide-live" id="lol-guide-counters"><p>Consultando counters…</p></div></section>
        <p class="lol-guide-source">Build y runas: MetaBot.GG. Counters y estadísticas de enfrentamientos: OP.GG. Los datos dependen del parche, posición, rango, región y tamaño de muestra. Las habilidades y descripciones proceden de Riot Games Data Dragon.</p>
        <p><a class="lol-guide-data-link" id="lol-guide-source" href="${guideUrl(selectedGuideRole)}" target="_blank" rel="noopener noreferrer">VER BUILD COMPLETA EN METABOT ↗</a></p>
      `;
      const roleSelect=guide.querySelector("#lol-guide-role");
      const buildBox=guide.querySelector("#lol-guide-build");
      const counterBox=guide.querySelector("#lol-guide-counters");
      const skillsBox=guide.querySelector("#lol-guide-skills");
      const sourceLink=guide.querySelector("#lol-guide-source");
      const prettyKey=key=>({
        winRate:"Porcentaje de victorias",matches:"Partidas",games:"Partidas",patch:"Parche",rank:"Rango",
        runes:"Runas",primaryRune:"Runa principal",secondaryRune:"Runa secundaria",summonerSpells:"Hechizos de invocador",
        items:"Objetos",startingItems:"Objetos iniciales",boots:"Botas",coreItems:"Objetos principales",
        skillOrder:"Orden de habilidades",pickRate:"Frecuencia de selección",role:"Posición",name:"Campeón",
        counters:"Counters",matchups:"Enfrentamientos",sampleSize:"Tamaño de muestra",description:"Descripción"
      }[key]||String(key).replace(/([A-Z])/g," $1").replace(/^./,s=>s.toUpperCase()));
      function guideDataHtml(value,depth=0){
        if(value===null||value===undefined||depth>5)return "";
        if(typeof value==="string"||typeof value==="number"||typeof value==="boolean")return '<span class="lol-guide-value">'+escapeHTML(String(value))+'</span>';
        if(Array.isArray(value))return value.length?'<ul>'+value.map(item=>'<li>'+guideDataHtml(item,depth+1)+'</li>').join("")+'</ul>':'<span class="lol-guide-muted">Sin datos publicados.</span>';
        if(typeof value==="object"){
          const hidden=new Set(["kind","game","gameTitle","themeColor","imageUrl","entries","cta","url","subtitle","title","content"]);
          const entries=Object.entries(value).filter(([key,val])=>!hidden.has(key)&&val!==null&&val!==undefined&&typeof val!=="function");
          return entries.length?'<div class="lol-guide-data-grid">'+entries.map(([key,val])=>'<div class="lol-guide-data-row"><b>'+escapeHTML(prettyKey(key))+'</b>'+guideDataHtml(val,depth+1)+'</div>').join("")+'</div>':'<span class="lol-guide-muted">MetaBot no publicó datos para este apartado.</span>';
        }
        return "";
      }
      function getGuidePayload(payload){
        const raw=payload?.result??payload;
        const structured=raw?.structuredContent??raw?.data;
        if(structured)return structured;
        const textContent=Array.isArray(raw?.content)?raw.content.map(item=>item?.text||"").filter(Boolean).join("\\n"):"";
        if(textContent){try{return JSON.parse(textContent)}catch{return {resultado:textContent}}}
        return raw;
      }
      async function requestGuideTool(toolName,role){
        const tools=await getMetaTools();
        const tool=tools.find(item=>item.name===toolName);
        if(!tool)throw new Error("La herramienta "+toolName+" no está disponible.");
        const args=buildMetaArguments(tool,{role,first:ch.name,second:""});
        const response=await fetch(METABOT_API+"/api/metabot/call",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:tool.name,arguments:args})});
        const payload=await response.json();
        if(!response.ok)throw new Error(payload.error||"No se pudo consultar "+toolName+".");
        return getGuidePayload(payload);
      }
      async function loadOpggCounters(role){
        const rolePath=({top:"top",jungle:"jungle",mid:"mid",bot:"bot",support:"support"})[role]||"mid";
        const slug=matchupSlug(ch.name).toLowerCase();
        const sourceUrl="https://op.gg/lol/champions/"+encodeURIComponent(slug)+"/counters/"+rolePath;
        const response=await fetchWithTimeout("https://r.jina.ai/"+sourceUrl,20000);
        if(!response.ok)throw new Error("OP.GG no respondió (HTTP "+response.status+").");
        const markdown=await response.text();
        const lines=markdown.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
        const compact=value=>normalize(value).replace(/[^a-z0-9]/g,"");
        const resolveName=raw=>{
          const source=String(raw||"");
          const imageAlt=source.match(/!?\[\s*(?:Image:\s*)?([^\]]+?)\s*\]\([^)]*\)/i);
          const specialImage=source.match(/Image:\s*([^†】]+?)(?:†|】|$)/i);
          const cleaned=(imageAlt?.[1]||specialImage?.[1]||source)
            .replace(/【[^】]*】/g," ")
            .replace(/!?(?:\[[^\]]*\])\([^)]*\)/g," ")
            .replace(/<[^>]+>/g," ")
            .replace(/^Image:\s*/i,"")
            .replace(/^[*•#\-\s]+/,"")
            .replace(/\s+/g," ").trim();
          const key=compact(cleaned);
          if(!key)return null;
          return champions.filter(candidate=>{
            const name=compact(candidate.name),localized=compact(candidate.nameEs);
            return key===name||key===localized||key.endsWith(name)||key.endsWith(localized);
          }).sort((a,b)=>Math.max(compact(b.name).length,compact(b.nameEs).length)-Math.max(compact(a.name).length,compact(a.nameEs).length))[0]||null;
        };
        const records=[],seen=new Set();
        for(let i=0;i<lines.length;i++){
          const candidate=resolveName(lines[i]);
          if(!candidate||candidate.id===ch.id||seen.has(candidate.id))continue;
          let rate=null,games=null,rateLine=-1;
          for(let j=i;j<Math.min(lines.length,i+10);j++){
            const clean=lines[j].replace(/[*_\x60]/g," ").replace(/,/g,"").trim();
            const rateMatch=clean.match(/(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*%(?:\s|$)/);
            if(rateMatch){rate=Number(rateMatch[1]);rateLine=j;break;}
            if(j>i&&resolveName(lines[j]))break;
          }
          if(rateLine>=0){
            for(let k=rateLine;k<Math.min(lines.length,rateLine+6);k++){
              const clean=lines[k].replace(/[*_\x60]/g," ").replace(/,/g,"").trim();
              const gameMatch=clean.match(/(?:^|\s)(\d{1,7})(?:\s|$)/);
              if(gameMatch){games=Number(gameMatch[1]);if(games>100)break;games=null;}
              if(k>rateLine&&resolveName(lines[k]))break;
            }
          }
          if(rate!==null&&rate>=0&&rate<=100&&Number.isFinite(games)&&games>0){
            records.push({champion:candidate,winRate:rate,games});
            seen.add(candidate.id);
          }
        }
        if(!records.length)throw new Error("OP.GG respondió, pero su formato no permitió leer las filas de campeones, porcentajes y partidas para "+ch.nameEs+".");
        const weak=records.filter(item=>item.winRate<50).sort((a,b)=>a.winRate-b.winRate||b.games-a.games).slice(0,5);
        const strong=records.filter(item=>item.winRate>50).sort((a,b)=>b.winRate-a.winRate||b.games-a.games).slice(0,5);
        const patchMatch=markdown.match(/^#\s+.+?Patch\s+([0-9.]+)/im);
        const patch=patchMatch?patchMatch[1]:"parche actual";
        const renderList=(items,emptyText)=>items.length
          ?'<div class="lol-opgg-counter-list">'+items.map(item=>'<button type="button" class="lol-opgg-counter" data-counter-enemy="'+escapeHTML(item.champion.name)+'"><img src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/'+encodeURIComponent(item.champion.id)+'.png" alt="" loading="lazy"><span class="lol-opgg-counter-name"><b>'+escapeHTML(item.champion.nameEs)+'</b><small>'+item.games.toLocaleString("es-CL")+' partidas</small></span><strong>'+item.winRate.toFixed(2).replace(".",",")+'%</strong></button>').join("")+'</div>'
          :'<p class="lol-guide-muted">'+emptyText+'</p>';
        counterBox.innerHTML=
          '<div class="lol-opgg-counter-heading"><span>'+escapeHTML(ch.nameEs.toUpperCase())+' · CONTADOR · '+escapeHTML(patch)+'</span><a href="'+escapeHTML(sourceUrl)+'" target="_blank" rel="noopener noreferrer">VER EN OP.GG ↗</a></div>'+
          '<div class="lol-opgg-counter-columns">'+
          '<section><h5>DÉBIL CONTRA</h5>'+renderList(weak,"OP.GG no publicó enfrentamientos por debajo del 50%.")+'</section>'+
          '<section><h5>FUERTE CONTRA</h5>'+renderList(strong,"OP.GG no publicó enfrentamientos por encima del 50%.")+'</section>'+
          '</div><p class="lol-guide-muted">Porcentaje de victorias de '+escapeHTML(ch.nameEs)+' en cada enfrentamiento. Datos de OP.GG para '+escapeHTML(rolePath.toUpperCase())+'.</p>';
        counterBox.querySelectorAll("[data-counter-enemy]").forEach(button=>button.addEventListener("click",()=>{
          const enemy=button.dataset.counterEnemy;
          if(matchupMine)matchupMine.value=ch.name;
          if(matchupEnemy)matchupEnemy.value=enemy;
          if(matchupLane)matchupLane.value=role;
          modal.hidden=true;
          document.body.classList.remove("lol-modal-open");
          document.querySelector("#lol-matchups")?.scrollIntoView({behavior:"smooth",block:"start"});
          compareMatchup();
        }));
      }
      async function loadChampionGuide(role){
        selectedGuideRole=role;
        sourceLink.href=guideUrl(role);
        buildBox.innerHTML="<p>Consultando runas, hechizos y objetos en MetaBot.GG…</p>";
        counterBox.innerHTML="<p>Consultando counters en OP.GG…</p>";
        skillsBox.innerHTML="<p>El orden estadístico de habilidades se mostrará si MetaBot lo incluye en la build.</p>";
        try{
          const build=await requestGuideTool("get_entity_build",role);
          buildBox.innerHTML=guideDataHtml(build)||'<p class="lol-guide-muted">MetaBot no devolvió datos de build para esta posición.</p>';
          const skillOrder=build?.skillOrder||build?.skill_order||build?.skillsOrder||build?.abilityOrder;
          if(skillOrder)skillsBox.innerHTML=guideDataHtml(skillOrder);
        }catch(error){
          console.warn("MetaBot build:",error);
          buildBox.innerHTML='<p class="lol-guide-muted">'+escapeHTML(error.message||"No se pudo cargar la build.")+'</p>';
        }
        try{
          await loadOpggCounters(role);
        }catch(error){
          console.warn("OP.GG counters:",error);
          counterBox.innerHTML='<p class="lol-guide-muted">'+escapeHTML(error.message||"No se pudieron cargar los counters de OP.GG.")+'</p>';
        }
      }
      roleSelect?.addEventListener("change",()=>loadChampionGuide(roleSelect.value));
      const abilityBox=guide.querySelector(".lol-champion-abilities");
      try{
        const detailResponse=await fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/es_MX/champion/"+encodeURIComponent(ch.id)+".json",{cache:"force-cache"});
        if(!detailResponse.ok)throw Error("No se pudieron cargar las habilidades");
        const detailData=await detailResponse.json();
        const detail=detailData.data?.[ch.id];
        if(!detail)throw Error("Ficha de campeón no disponible");
        const passive=detail.passive;
        const abilities=Array.isArray(detail.spells)?detail.spells:[];
        abilityBox.innerHTML=
          (passive?'<p><b>Pasiva — '+escapeHTML(cleanText(passive.name))+':</b> '+escapeHTML(cleanText(passive.description))+'</p>':'')+
          abilities.map((spell,index)=>'<p><b>'+["Q","W","E","R"][index]+' — '+escapeHTML(cleanText(spell.name))+':</b> '+escapeHTML(cleanText(spell.description))+'</p>').join("");
      }catch(error){
        abilityBox.innerHTML="<p>No se pudieron cargar las habilidades oficiales ahora. Inténtalo de nuevo más tarde.</p>";
      }
      loadChampionGuide(selectedGuideRole);
      modal.hidden=false;document.body.classList.add("lol-modal-open");
    });
    modal.querySelectorAll("[data-close-champion]").forEach(el=>el.addEventListener("click",()=>{modal.hidden=true;document.body.classList.remove("lol-modal-open");}));
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!modal.hidden){modal.hidden=true;document.body.classList.remove("lol-modal-open");}});
    render();
  }catch(error){console.warn("No se pudo cargar el catálogo de campeones",error);status.textContent="CATÁLOGO NO DISPONIBLE";grid.innerHTML='<p class="news-empty">No se pudo conectar con los datos oficiales de campeones. Comprueba tu conexión e inténtalo de nuevo.</p>';}
}
loadLolChampions();
