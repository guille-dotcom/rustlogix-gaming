/**
 * RustLogix · Worker independiente para builds de League of Legends.
 * Fuente: página pública de enfrentamientos de MetaBot.
 *
 * GET /api/lol/build?champion=Akali&enemy=Yone&lane=middle
 */
const ALLOWED_LANES = new Set(["top", "jungle", "middle", "bottom", "support"]);
const corsHeaders = {
  "Access-Control-Allow-Origin": "https://guille-dotcom.github.io",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

function htmlToText(html) {
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<img\b[^>]*\balt=(["'])(.*?)\1[^>]*>/gi, "\nImage: $2\n")
    .replace(/<\/(?:h[1-6]|p|li|section|article|tr|div)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
    if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
    if (url.pathname !== "/api/lol/build") return json({ error: "Ruta no encontrada." }, 404);

    const champion = (url.searchParams.get("champion") || "").trim();
    const enemy = (url.searchParams.get("enemy") || "").trim();
    const lane = (url.searchParams.get("lane") || "middle").trim().toLowerCase();
    if (!/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(champion) ||
        !/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(enemy)) {
      return json({ error: "Debes indicar dos campeones válidos." }, 400);
    }
    if (!ALLOWED_LANES.has(lane)) return json({ error: "Línea no válida." }, 400);

    const role = ({ top: "TOP", jungle: "JUNGLE", middle: "MIDDLE", bottom: "BOTTOM", support: "SUPPORT" })[lane];
    const slug = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "");
    const page = "https://metabot.gg/en/league/champion/" + slug(champion) + "/matchups/" + slug(enemy) + "?role=" + role;
    const cacheKey = new Request(url.toString(), { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
      return new Response(cached.body, { status: cached.status, headers });
    }

    try {
      const upstream = await fetch(page, {
        headers: {
          "Accept": "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 (compatible; RustLogix/1.0)"
        },
        signal: AbortSignal.timeout(12000)
      });
      if (!upstream.ok) return json({ error: "MetaBot no respondió correctamente.", upstreamStatus: upstream.status, page }, 502);
      const html = await upstream.text();
      if (!html || html.length < 1000) return json({ error: "MetaBot devolvió una página incompleta.", page }, 502);

      const body = htmlToText(html);
      const championName = champion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const enemyName = enemy.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const matchupPattern = new RegExp(slug(champion) + "[\\s\\S]{0,180}" + slug(enemy), "i");
      if (!matchupPattern.test(body) || !/Best .{1,60} Build vs/i.test(body) || !/Best .{1,60} Runes vs/i.test(body)) {
        return json({ error: "La página no contiene una build y runas reconocibles para este enfrentamiento.", page }, 502);
      }

      const response = new Response(body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-RustLogix-Source": "MetaBot"
        }
      });
      await cache.put(cacheKey, response.clone());
      return response;
    } catch (error) {
      return json({ error: "No se pudo consultar la página pública de enfrentamientos de MetaBot.", detail: String(error?.message || error), page }, 502);
    }
  }
};
