const fs = require("node:fs");

const FEEDS = [
  { group:"rust", game:"RUST", query:"Rust Facepunch game update wipe survival", label:"SUPERVIVENCIA", image:"image-rust" },
  { group:"lol", game:"LEAGUE OF LEGENDS", query:"League of Legends Riot Games patch champions esports", label:"MOBA / COMPETITIVO", image:"image-lol" },
  { group:"other", game:"VALORANT", query:"VALORANT Riot Games update esports", label:"FPS", image:"image-lol" },
  { group:"other", game:"FORTNITE", query:"Fortnite Epic Games update esports", label:"BATTLE ROYALE", image:"image-setup" },
  { group:"other", game:"MINECRAFT", query:"Minecraft Mojang update news", label:"SANDBOX", image:"image-rust" },
  { group:"other", game:"GRAND THEFT AUTO", query:"Grand Theft Auto GTA Rockstar Games", label:"MUNDO ABIERTO", image:"image-setup" },
  { group:"gaming", game:"GAMING", query:"video games gaming industry events esports", label:"INDUSTRIA", image:"image-setup" }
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
function tag(block, name) {
  const match=block.match(new RegExp("<"+name+"(?:\\s+[^>]*)?>([\\s\\S]*?)</"+name+">","i"));
  return match ? decode(match[1].replace(/<[^>]+>/g," ")) : "";
}
async function getFeed(feed) {
  const url="https://news.google.com/rss/search?q="+encodeURIComponent(feed.query)+"&hl=es-419&gl=CL&ceid=CL:es-419";
  const response=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 RustLogixNews/1.0"},signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw new Error(feed.game+" HTTP "+response.status);
  const xml=await response.text();
  console.log(feed.game+" RSS HTTP "+response.status+"; bytes "+xml.length+"; inicio: "+xml.slice(0,220).replace(/\s+/g," "));
  const blocks=xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<[/]item>/gi)||[];
  console.log(feed.game+" bloques RSS detectados: "+blocks.length);
  return blocks.map(block=>{
    const title=tag(block,"title");
    const link=tag(block,"link");
    const pubDate=tag(block,"pubDate");
    const description=tag(block,"description");
    const source=tag(block,"source")||feed.game;
    return {title,link,pubDate,description,source,game:feed.game,group:feed.group,label:feed.label,image:feed.image};
  }).filter(item=>item.title&&/^https?:/i.test(item.link)&&!Number.isNaN(Date.parse(item.pubDate)));
}
(async()=>{
  const results=await Promise.allSettled(FEEDS.map(getFeed));
  const all=results.filter(x=>x.status==="fulfilled").flatMap(x=>x.value);
  const cutoff=Date.now()-90*24*60*60*1000, seen=new Set();
  const items=all.filter(item=>{
    const date=Date.parse(item.pubDate), key=item.title.toLowerCase().replace(/[^a-z0-9]/g,"");
    if(date<cutoff||date>Date.now()+86400000||seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a,b)=>Date.parse(b.pubDate)-Date.parse(a.pubDate));
  const output={updatedAt:new Date().toISOString(),items,failed:results.map((r,i)=>r.status==="rejected"?FEEDS[i].game:null).filter(Boolean)};
  if(!items.length) throw new Error("Google Noticias no devolvió titulares válidos; resultados por fuente: "+results.map((r,i)=>FEEDS[i].game+": "+(r.status==="rejected"?String(r.reason):r.value.length+" válidos")).join(" | "));
  fs.writeFileSync("news.json",JSON.stringify(output,null,2)+"\n");
  console.log("Noticias publicadas: "+items.length+"; fuentes fallidas: "+output.failed.join(", "));
})().catch(error=>{console.error(error);process.exitCode=1;});
