import fs from "node:fs";
import * as cheerio from "cheerio";
const SOURCES = [
  { id: "twitch", name: "Twitch Drops", url: "https://twitch.facepunch.com/" },
  { id: "kick", name: "Kick Drops", url: "https://kick.facepunch.com/" }
];
const TIME_ZONE = "America/Santiago";
function clean(value) { return String(value || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim(); }
function absoluteDate(value) {
  if (!value) return null;
  const parsed = new Date(value.replace(/\s+at\s+/i, " ").replace(/\s+UTC$/i, " UTC"));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
function formatChile(value) {
  if (!value) return null;
  return new Intl.DateTimeFormat("es-CL", { timeZone: TIME_ZONE, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}
function getCampaign(text, $) {
  const dates = [...text.matchAll(/([A-Z][a-z]+\s+\d{1,2},\s*\d{4}\s+at\s+\d{1,2}:\d{2}(?::\d{2})?\s*[AP]M\s*(?:UTC|GMT)?)/gi)].map(match => match[1]);
  const range = dates.length >= 2 ? dates : null;
  const headings = $("h1,h2,h3,h4,[role='heading']").map((_, el) => clean($(el).text())).get();
  const title = headings.find(x => /(?:Twitch|Kick)\s+Rust|Rust.*(?:20\d{2})/i.test(x) && !/drops metrics|general drops|streamer drops/i.test(x))
    || headings.find(x => /Rustmas|Season's Beatings/i.test(x))
    || (text.match(/(?:Twitch|Kick)\s+Rustmas\s+\d{4}/i) || [])[0]
    || (text.match(/Rustmas\s+\d{4}/i) || [])[0]
    || "Campaña Rust";
  return { name: title, start: range ? absoluteDate(range[1]) : null, end: range ? absoluteDate(range[2]) : null };
}
function extractRewards($) {
  const candidates = [];
  $("body *").each((_, el) => {
    const node = $(el), txt = clean(node.text());
    if (!txt || txt.length > 180 || txt.length < 5) return;
    const durations = [...txt.matchAll(/\b(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?)\b/gi)];
    if (durations.length !== 1 || !node.find("img,video[poster],[style*='background-image']").length) return;
    const duration = durations[0];
    const rewardName = clean(txt.replace(duration[0], "").replace(/\b\d[\d,]*\s*claimed\b/gi, "").replace(/\b(General Drops|Streamer Drops|Online|Random)\b/gi, ""));
    if (!rewardName || rewardName.length > 90) return;
    const amount = Number(duration[1]), unit = /min/i.test(duration[2]) ? "min" : "h";
    let image = node.find("img").first().attr("src") || node.find("img").first().attr("data-src") || node.find("video[poster]").first().attr("poster") || null;
    if (image && image.startsWith("//")) image = "https:" + image;
    candidates.push({ name: rewardName, watch: amount + " " + unit, minutes: unit === "h" ? amount * 60 : amount, image });
  });
  candidates.sort((a,b) => a.name.length - b.name.length);
  const seen = new Set();
  return candidates.filter(item => { const key = item.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a,b) => a.minutes - b.minutes);
}
async function fetchPlatform(source) {
  const response = await fetch(source.url, { headers: { "User-Agent": "Mozilla/5.0 RustLogixDropsBot/1.0", "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(source.name + ": HTTP " + response.status);
  const html = await response.text(), $ = cheerio.load(html), text = clean($("body").text());
  if (!text || !/General Drops/i.test(text)) throw new Error(source.name + ": la página oficial cambió o no muestra una campaña");
  const campaign = getCampaign(text, $), drops = extractRewards($);
  if (!campaign.start || !campaign.end) throw new Error(source.name + ": no se pudieron verificar las fechas oficiales; se conserva el último dato válido");
  if (!drops.length || drops.some(drop => /loading|placeholder/i.test(drop.name))) throw new Error(source.name + ": recompensas incompletas o marcadores de carga; se conserva el último dato válido");
  const now = Date.now(), start = campaign.start ? new Date(campaign.start).getTime() : null, end = campaign.end ? new Date(campaign.end).getTime() : null;
  let status = "unknown";
  if (start && end) status = now < start ? "upcoming" : now <= end ? "active" : "ended";
  else if (/\bLive\s*Now\b|\bLive\b/i.test(text)) status = "active";
  else if (/\bUpcoming\b/i.test(text)) status = "upcoming";
  return { id: source.id, label: source.name, url: source.url, campaign: campaign.name, start: campaign.start, end: campaign.end, startChile: formatChile(campaign.start), endChile: formatChile(campaign.end), status, drops, updatedAt: new Date().toISOString() };
}
(async () => {
  let previous = { platforms: [] };
  try { previous = JSON.parse(fs.readFileSync("drops.json", "utf8")); } catch {}
  const previousById = new Map((previous.platforms || []).map(platform => [platform.id, platform]));
  const platforms = await Promise.all(SOURCES.map(async source => {
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const platform = await fetchPlatform(source);
        console.log(source.name + ": datos oficiales verificados (intento " + attempt + ").");
        return platform;
      } catch (error) {
        lastError = error;
        console.warn(source.name + ": intento " + attempt + "/3 fallido: " + error.message);
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
      }
    }
    const lastValid = previousById.get(source.id);
    if (lastValid) {
      console.warn(source.name + ": se conserva la última campaña válida; no se publican datos incompletos.");
      return lastValid;
    }
    throw lastError;
  }));
  fs.writeFileSync("drops.json", JSON.stringify({ updatedAt: new Date().toISOString(), timeZone: TIME_ZONE, platforms }, null, 2) + "\n");
  console.log("Drops actualizados: " + platforms.map(p => p.label + ": " + p.campaign + " (" + p.status + "), " + p.drops.length + " recompensas").join(" | "));
})().catch(error => { console.error(error); process.exitCode = 1; });
