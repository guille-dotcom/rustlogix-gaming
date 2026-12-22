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

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return json({ error: "Método no permitido." }, 405);
    }

    if (url.pathname !== "/api/lol/build") {
      return json({ error: "Ruta no encontrada." }, 404);
    }

    const champion = (url.searchParams.get("champion") || "").trim();
    const enemy = (url.searchParams.get("enemy") || "").trim();
    const lane = (url.searchParams.get("lane") || "middle").trim().toLowerCase();

    if (!/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(champion) ||
        !/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(enemy)) {
      return json({ error: "Debes indicar dos campeones válidos." }, 400);
    }

    if (!ALLOWED_LANES.has(lane)) {
      return json({ error: "Línea no válida." }, 400);
    }

    const slug = value => value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    const page = new URL(
      "https://lolalytics.com/lol/" + slug(champion) +
      "/vs/" + slug(enemy) + "/build/"
    );
    page.searchParams.set("lane", lane);
    page.searchParams.set("vslane", lane);

    try {
      const upstream = await fetch("https://r.jina.ai/" + page.toString(), {
        headers: {
          "Accept": "text/plain",
          "User-Agent": "RustLogix-LoL-Worker/1.0"
        },
        cf: { cacheTtl: 300, cacheEverything: true }
      });

      if (!upstream.ok) {
        return json({
          error: "LoLalytics no respondió correctamente.",
          upstreamStatus: upstream.status
        }, 502);
      }

      const body = await upstream.text();
      if (!body || body.length < 300) {
        return json({ error: "LoLalytics devolvió una respuesta incompleta." }, 502);
      }

      return new Response(body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300"
        }
      });
    } catch (error) {
      return json({
        error: "No se pudo consultar LoLalytics.",
        detail: String(error?.message || error)
      }, 502);
    }
  }
};
