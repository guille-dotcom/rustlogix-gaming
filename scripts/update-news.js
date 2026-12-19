const fs = require("node:fs");
const MAX_ITEMS = 42;

const GAMING_GLOSSARY = [
  [/\bTwitch\s+Drops?\b/gi, "Twitch Drops"],
  [/\bKick\s+Drops?\b/gi, "Kick Drops"],
  [/\bDrops?\b/gi, "Drops"],
  [/\bForce\s+Wipe\b/gi, "Force Wipe"],
  [/\bWipes?\b/gi, "Wipe"],
  [/\bBlueprints?\b/gi, "Blueprint"],
  [/\bSkins?\b/gi, "Skin"],
  [/\bStreamers?\b/gi, "Streamer"],
  [/\bBattle\s+Pass(es)?\b/gi, "Battle Pass"],
  [/\bPatch\s+Notes\b/gi, "Patch Notes"],
  [/\bDevBlogs?\b/gi, "DevBlog"],
  [/\bHotfix(es)?\b/gi, "Hotfix"],
  [/\bMatchmaking\b/gi, "Matchmaking"],
  [/\bPvP\b/gi, "PvP"], [/\bPvE\b/gi, "PvE"],
  [/\bFPS\b/gi, "FPS"], [/\bDLCs?\b/gi, "DLC"],
  [/\bGOTY\b/gi, "GOTY"], [/\bRustmas\b/gi, "Rustmas"],
  [/\bNerfs?\b/gi, "Nerf"], [/\bBuffs?\b/gi, "Buff"]
];
function protectGamingTerms(value) {
  const saved = [];
  let text = String(value || "");
  for (const [pattern, canonical] of GAMING_GLOSSARY) {
    text = text.replace(pattern, () => {
      const token = `ZXQGLOSSARY${saved.length}QXZ`;
      saved.push([token, canonical]);
      return token;
    });
  }
  return { text, restore(result) {
    let restored = result;
    for (const [token, canonical] of saved) restored = restored.replace(new RegExp(token, "g"), canonical);
    return restored;
  }};
}

const FEEDS = [
  { group:"rust", game:"RUST", query:"Rust Facepunch game update wipe survival", label:"SUPERVIVENCIA", image:"image-rust" },
  { group:"lol", game:"LEAGUE OF LEGENDS", query:"League of Legends Riot Games patch champions esports", label:"MOBA / COMPETITIVO", image:"image-lol" },
  { group:"other", game:"VALORANT", query:"VALORANT Riot Games update esports", label:"FPS", image:"image-lol" },
  { group:"other", game:"FORTNITE", query:"Fortnite Epic Games update esports", label:"BATTLE ROYALE", image:"image-setup" },
  { group:"other", game:"MINECRAFT", query:"Minecraft Mojang update news", label:"SANDBOX", image:"image-rust" },
  { group:"other", game:"GRAND THEFT AUTO", query:"Grand Theft Auto GTA Rockstar Games", label:"MUNDO ABIERTO", image:"image-setup" },
  { group:"gaming", game:"GAMING", query:"video games gaming industry events esports", label:"INDUSTRIA", image:"image-setup" }
];

// Fuentes editoriales y búsquedas RSS adicionales para cubrir juegos con pocas noticias.
const googleNews = query => "https://news.google.com/rss/search?q=" + encodeURIComponent(query) + "&hl=es-419&gl=CL&ceid=CL:es-419";
const RSS_FEEDS = [
  { url:googleNews('Rust game Facepunch Studios update Rustmas wipe'), group:"rust", game:"RUST", label:"SUPERVIVENCIA" },
  { url:googleNews('"League of Legends" OR LoL Riot Games'), group:"lol", game:"LEAGUE OF LEGENDS", label:"MOBA / COMPETITIVO" },
  { url:"https://data.rito.news/val/es-mx/news.rss", group:"other", game:"VALORANT", label:"FPS" },
  { url:googleNews('VALORANT Riot Games esports actualización'), group:"other", game:"VALORANT", label:"FPS" },
  { url:googleNews('Fortnite Epic Games actualización Winterfest'), group:"other", game:"FORTNITE", label:"BATTLE ROYALE" },
  { url:"https://www.minecraft.net/en-us/feeds/community-content/rss", group:"other", game:"MINECRAFT", label:"SANDBOX" },
  { url:googleNews('Minecraft Mojang actualización'), group:"other", game:"MINECRAFT", label:"SANDBOX" },
  { url:googleNews('"GTA 6" OR "Grand Theft Auto" Rockstar'), group:"other", game:"GRAND THEFT AUTO", label:"MUNDO ABIERTO" },
  { url:"https://rust.facepunch.com/rss/blog/", group:"rust", game:"RUST", label:"SUPERVIVENCIA" },
  { url:googleNews('site:rust.facepunch.com/news Rust Facepunch'), group:"rust", game:"RUST", label:"SUPERVIVENCIA" },
  { url:"https://www.gamespot.com/feeds/game-news", group:"gaming", game:"GAMING", label:"INDUSTRIA" }
];

function decode(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")
    .replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)))
    .trim();
}
function attr(tagText, name) {
  const match = tagText.match(new RegExp(name + "\\s*=\\s*[\"']([^\"']+)[\"']", "i"));
  return match ? decode(match[1]) : "";
}
function tag(block, name) {
  const match=block.match(new RegExp("<"+name+"(?:\\s+[^>]*)?>([\\s\\S]*?)</"+name+">","i"));
  return match ? decode(match[1].replace(/<[^>]+>/g," ")) : "";
}
function directArticleUrl(value) {
  try {
    const parsed=new URL(value);
    const target=parsed.searchParams.get("url");
    return target && /^https?:/i.test(target) ? target : value;
  } catch { return value; }
}
function isGenericImage(value) {
  return /(?:gravatar|avatar|logo|author|placeholder|default-image|captcha|challenge|cloudflare|loader\.svg|pixel\.gif|1x1\.gif|gamer-controller-christmas-lights|lh3\.googleusercontent\.com\/J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc)/i.test(value || "");
}
async function searchRelatedImage(item) {
  const query = [item.title, item.game].filter(Boolean).join(" ");
  const headers = { "User-Agent": "Mozilla/5.0 RustLogixNews/1.0" };
  const stop = new Set(["para","desde","despues","después","sobre","juego","juegos","noticia","nuevo","nueva","the","and","for","with","after","from","game","games","update","news"]);
  const tokens = value => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z0-9]+/).filter(word=>word.length>3&&!stop.has(word));
  const wanted = new Set([...tokens(item.title), ...tokens(item.game)]);
  try {
    const url = "https://www.bing.com/images/search?q=" + encodeURIComponent(query) + "&format=rss";
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    if (response.ok) {
      const xml = await response.text();
      const blocks = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
      for (const block of blocks) {
        const resultTitle = tag(block,"title");
        const resultTokens = tokens(resultTitle);
        const overlap = resultTokens.filter(word=>wanted.has(word)).length;
        const minMatch = wanted.size < 4 ? 1 : 2;
        if (overlap < minMatch) continue;
        const tags = block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*>/gi) || [];
        for (const tagText of tags) {
          const candidate = attr(tagText,"url");
          if (/^https?:\/\//i.test(candidate) && !isGenericImage(candidate)) return candidate;
        }
      }
    }
  } catch (error) {
    console.warn("Búsqueda de portada relacionada fallida para " + item.title + ": " + error.message);
  }
  // Si no hay coincidencia verificable, se deja la portada vacía en vez de mostrar una imagen ajena.
  return "";
}
function rssImage(block) {
  const tags = block.match(/<(?:enclosure|media:thumbnail|media:content)\b[^>]*>/gi) || [];
  for (const tagText of tags) {
    const image = attr(tagText, "url");
    if (/^https?:\/\//i.test(image) && !isGenericImage(image)) return image;
  }
  // Algunos feeds publican miniaturas con etiquetas no estándar.
  const extraTags = block.match(/<(?:news:image|image|thumbnail|imageURL|imageurl)\b[^>]*>/gi) || [];
  for (const tagText of extraTags) {
    const image = attr(tagText, "url") || attr(tagText, "href") || attr(tagText, "src");
    if (/^https?:\/\//i.test(image) && !isGenericImage(image)) return image;
  }
  const encoded = block.match(/<(?:content:encoded|description)\b[^>]*>([\s\S]*?)<\/(?:content:encoded|description)>/i)?.[1] || "";
  const decodedHtml = decode(encoded);
  const imageTag = decodedHtml.match(/<img\b[^>]*>/i)?.[0] || "";
  const image = attr(imageTag, "src") || attr(imageTag, "data-src") || attr(imageTag, "data-original");
  return /^https?:\/\//i.test(image) && !isGenericImage(image) ? image : "";
}
function xmlBlocks(xml, name) {
  return xml.match(new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>[\\s\\S]*?<\\/(?:[\\w.-]+:)?" + name + "\\s*>", "gi")) || [];
}
function xmlValue(block, names) {
  for (const name of names) {
    const match = block.match(new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + name + "\\s*>", "i"));
    if (match) return decode(match[1].replace(/<[^>]+>/g, " "));
  }
  return "";
}
function atomLink(block) {
  const links = block.match(/<(?:[\\w.-]+:)?link\\b[^>]*>/gi) || [];
  const preferred = links.find(value => /rel\\s*=\\s*["']alternate["']/i.test(value)) || links.find(value => /href\\s*=/i.test(value));
  return preferred ? attr(preferred, "href") : xmlValue(block, ["link"]);
}
function feedItemImage(block) {
  const standard = rssImage(block);
  if (standard) return standard;
  const tags = block.match(/<(?:[\\w.-]+:)?(?:content|thumbnail|image)\\b[^>]*>/gi) || [];
  for (const tagText of tags) {
    const candidate = attr(tagText, "url") || attr(tagText, "href") || attr(tagText, "src");
    if (/^https?:\\/\\//i.test(candidate) && !isGenericImage(candidate)) return candidate;
  }
  return "";
}
async function getFeed(feed) {
  const url=feed.url || ("https://www.bing.com/news/search?q="+encodeURIComponent(feed.query)+"&format=rss&setlang=es-cl");
  const response=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 RustLogixNews/1.0"},signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw new Error(feed.game+" HTTP "+response.status);
  const xml=await response.text();
  const rssItems=xmlBlocks(xml,"item");
  const atomEntries=xmlBlocks(xml,"entry");
  const blocks=rssItems.length ? rssItems : atomEntries;
  console.log(feed.game+" feed HTTP "+response.status+"; bytes "+xml.length+"; RSS "+rssItems.length+"; Atom "+atomEntries.length);
  return blocks.map(block=>{
    const title=xmlValue(block,["title"]);
    const link=directArticleUrl(atomEntries.length && !rssItems.length ? atomLink(block) : xmlValue(block,["link"]));
    const pubDate=xmlValue(block,["pubDate","published","updated","date"]);
    const description=xmlValue(block,["description","summary","content","encoded"]);
    const source=xmlValue(block,["source","author","name"])||feed.game;
    return {title,link,pubDate,description,source,game:feed.game,group:feed.group,label:feed.label,image:feedItemImage(block)};
  }).filter(item=>item.title&&/^https?:/i.test(item.link)&&!Number.isNaN(Date.parse(item.pubDate)));
}
(async()=>{
  const ALL_FEEDS=[...FEEDS,...RSS_FEEDS];
  const results=await Promise.allSettled(ALL_FEEDS.map(getFeed));
  const all=results.filter(x=>x.status==="fulfilled").flatMap(x=>x.value);
  const cutoff=Date.now()-90*24*60*60*1000, seen=new Set();
  const hasOfficialRustmas = all.some(item => item.game === "RUST" && /rust\.facepunch\.com\/news\/merry-rustmas-26/i.test(item.link));
  const sortedItems=all.filter(item=>{
    if (hasOfficialRustmas && item.game === "RUST" && /rustmas/i.test(item.title) && !/rust\\.facepunch\\.com/i.test(item.link)) return false;
    const date=Date.parse(item.pubDate), key=item.title.toLowerCase().replace(/[^a-z0-9]/g,"");
    if(date<cutoff||date>Date.now()+86400000||seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a,b)=>Date.parse(b.pubDate)-Date.parse(a.pubDate));
  // Evita que un juego con muchas noticias desplace por completo a los demás.
  const GAME_ORDER=["RUST","LEAGUE OF LEGENDS","VALORANT","FORTNITE","MINECRAFT","GRAND THEFT AUTO","GAMING"];
  const balanced=GAME_ORDER.flatMap(game=>sortedItems.filter(item=>item.game===game).slice(0,6));
  const selected=new Set(balanced);
  const items=[...balanced,...sortedItems.filter(item=>!selected.has(item))]
    .sort((a,b)=>Date.parse(b.pubDate)-Date.parse(a.pubDate))
    .slice(0,MAX_ITEMS);
  async function translate(item) {
    if (/rust\.facepunch\.com\/news\/merry-rustmas-26/i.test(item.link)) {
      item.title = "Aventurarse en solitario";
      item.description = "¡La época más maravillosa del año ha llegado! El evento navideño de Rust ya está disponible junto con el Rustmas Winter Drops Fest.";
      return item;
    }
    const original=(item.title+"\n\n"+(item.description||"")).trim();
    if(!original) return item;
    const glossary = protectGamingTerms(original);
    try {
      const endpoint="https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q="+encodeURIComponent(glossary.text);
      const response=await fetch(endpoint,{headers:{"User-Agent":"Mozilla/5.0 RustLogix/1.0"},signal:AbortSignal.timeout(12000)});
      if(!response.ok) throw new Error("Traducción HTTP "+response.status);
      const data=await response.json();
      const translated=glossary.restore((data[0]||[]).map(part=>part[0]||"").join("").trim());
      const pieces=translated.split(/\n\s*\n/);
      if(pieces[0]) item.title=pieces[0].trim();
      if(pieces.length>1) item.description=pieces.slice(1).join(" ").trim();
    } catch(error) {
      console.warn("No se pudo traducir: "+item.title+" — "+error.message);
      item.translationPending=true;
    }
    return item;
  }
  function isMismatchedImage(item) {
    const title = (item.title || "").toLowerCase();
    const image = (item.image || "").toLowerCase();
    if (item.game === "FORTNITE" && /servidores|downtime|tiempo de inactividad|vuelven a estar en línea/.test(title) && /may-28|may_28/.test(image)) return true;
    if (item.game === "FORTNITE" && /winterfest|festival de invierno/.test(title) && /gamer-controller-christmas-lights/.test(image)) return true;
    return false;
}
async function articleImage(item) {
    if(item.image && isGenericImage(item.image)) item.image = "";
    if(item.image && !isMismatchedImage(item)) return item;
    if(isMismatchedImage(item)) item.image = "";
    try {
      const response=await fetch(item.link,{headers:{"User-Agent":"Mozilla/5.0 (compatible; RustLogixNews/1.0)"},redirect:"follow",signal:AbortSignal.timeout(10000)});
      if(!response.ok) throw new Error("HTTP "+response.status);
      const html=await response.text();
      const metaTags=html.match(/<meta\b[^>]*>/gi) || [];
      let image="";
      for(const meta of metaTags) {
        const key=(attr(meta,"property") || attr(meta,"name") || "").toLowerCase();
        if(["og:image","og:image:url","twitter:image","twitter:image:src"].includes(key)) {
          image=attr(meta,"content");
          if(image) break;
        }
      }
      if(!image) image=html.match(/"(?:image|thumbnailUrl)"\s*:\s*"(https?:[^"]+)"/i)?.[1] || "";
      if(!image) {
        const imageTag=html.match(/<img\b[^>]*>/i)?.[0] || "";
        image=attr(imageTag,"src") || attr(imageTag,"data-src");
      }
      if(image) {
        const absolute=new URL(image,response.url || item.link).href;
        if(/^https?:\/\//i.test(absolute) && !isGenericImage(absolute)) item.image=absolute;
      }
    } catch(error) {
      console.warn("Sin imagen en la página original para "+item.title+": "+error.message);
    }
    // Segundo intento con un lector de artículos cuando el medio bloquea el acceso directo.
    if(!item.image) {
      try {
        const readerUrl="https://r.jina.ai/"+item.link;
        const response=await fetch(readerUrl,{headers:{"User-Agent":"Mozilla/5.0 RustLogixNews/1.0"},signal:AbortSignal.timeout(12000)});
        if(response.ok) {
          const article=await response.text();
          const markdownImages=[...article.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/gi)]
            .map(match=>match[1].replace(/&amp;/g,"&"));
          const candidate=markdownImages.find(url=>!isGenericImage(url));
          if(candidate) item.image=candidate;
        }
      } catch(error) {
        console.warn("Lector alternativo sin imagen para "+item.title+": "+error.message);
      }
    }
    // Último recurso: buscar una portada relacionada con el titular exacto.
    if(!item.image) item.image = await searchRelatedImage(item);
    return item;
  }
async function mapLimit(list,limit,worker) {
    let next=0;
    await Promise.all(Array.from({length:Math.min(limit,list.length)},async()=>{
      while(next<list.length) {
        const index=next++;
        await worker(list[index]);
      }
    }));
  }
  await mapLimit(items,3,async item=>{ await Promise.all([translate(item),articleImage(item)]); });
  // Si el traductor limita las solicitudes (HTTP 429), conservamos el titular original.
  // Nunca eliminamos noticias válidas solo porque no se pudieron traducir.
  const output={updatedAt:new Date().toISOString(),items,failed:results.map((r,i)=>r.status==="rejected"?ALL_FEEDS[i].game:null).filter(Boolean)};
  if(!items.length) throw new Error("Bing Noticias no devolvió titulares válidos; resultados por fuente: "+results.map((r,i)=>ALL_FEEDS[i].game+": "+(r.status==="rejected"?String(r.reason):r.value.length+" válidos")).join(" | "));
  fs.writeFileSync("news.json",JSON.stringify(output,null,2)+"\n");
  console.log("Noticias publicadas: "+items.length+"; fuentes fallidas: "+output.failed.join(", "));
})().catch(error=>{console.error(error);process.exitCode=1;});
