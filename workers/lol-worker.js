/**
 * RustLogix · Worker independiente para builds de League of Legends.
 * No comparte rutas, secretos ni datos con el Worker de Rust.
 *
 * Endpoint:
 *   GET /api/lol/build?champion=Akali&enemy=Yone&lane=middle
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
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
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

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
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

    const slug = value => value.normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    const page = new URL(
      "https://lolalytics.com/lol/" + slug(champion) +
      "/vs/" + slug(enemy) + "/build/"
    );
    page.searchParams.set("lane", lane);
    page.searchParams.set("vslane", lane);

    // Cachear solo respuestas correctas para reducir peticiones repetidas.
    const cacheKey = new Request(url.toString(), { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
      return new Response(cached.body, { status: cached.status, headers });
    }

    const encoded = encodeURIComponent(page.toString());
    const readers = [
      { name: "Jina", url: "https://r.jina.ai/" + page.toString(), mode: "text" },
      { name: "AllOrigins", url: "https://api.allorigins.win/raw?url=" + encoded, mode: "html" },
      { name: "CorsProxy", url: "https://corsproxy.io/?url=" + encoded, mode: "html" }
    ];
    const failures = [];

    for (const reader of readers) {
      try {
        const upstream = await fetch(reader.url, {
          headers: {
            "Accept": "text/plain, text/html;q=0.9, */*;q=0.8",
            "User-Agent": "Mozilla/5.0 (compatible; RustLogix/1.0)"
          },
          signal: AbortSignal.timeout(15000)
        });
        if (!upstream.ok) {
          failures.push({ reader: reader.name, status: upstream.status });
          continue;
        }

        const raw = await upstream.text();
        const body = reader.mode === "html" ? htmlToText(raw) : raw;
        if (!body || body.length < 300) {
          failures.push({ reader: reader.name, error: "Respuesta incompleta" });
          continue;
        }

        const response = new Response(body, {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "X-RustLogix-Reader": reader.name
          }
        });
        await cache.put(cacheKey, response.clone());
        return response;
      } catch (error) {
        failures.push({ reader: reader.name, error: String(error?.message || error) });
      }
    }

    return json({
      error: "No se pudo obtener la build de LoLalytics. Todos los lectores fallaron.",
      failures
    }, 502);
  }
};
