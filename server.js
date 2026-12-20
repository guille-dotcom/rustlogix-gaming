import http from "node:http";

const PORT = Number(process.env.PORT || 10000);
const MCP_URL = process.env.METABOT_MCP_URL || "https://metabot.gg/api/mcp";
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || "https://guille-dotcom.github.io,http://localhost:5500,http://127.0.0.1:5500")
    .split(",").map(value => value.trim()).filter(Boolean)
);
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 40;
const buckets = new Map();
const playerSearchCache = new Map();
const battleMetricsOverviewCache = new Map();
const PLAYER_SEARCH_CACHE_MS = 5 * 60_000;

function extractBattleMetricsDuration(html) {
  if (typeof html !== "string" || !html) return null;
  const tags = [...html.matchAll(/<time\b([^>]*)>([\s\S]*?)<\/time>/gi)];
  const candidates = [];
  for (const match of tags) {
    const attrs = match[1] || "";
    const datetime = attrs.match(/\bdatetime=["'](P[^"']+)["']/i)?.[1];
    if (!datetime) continue;
    const parts = datetime.match(/^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (!parts) continue;
    const seconds = Number(parts[1] || 0) * 86400 + Number(parts[2] || 0) * 3600 + Number(parts[3] || 0) * 60 + Number(parts[4] || 0);
    if (Number.isFinite(seconds) && seconds > 0) candidates.push({ seconds, index: match.index || 0 });
  }
  if (!candidates.length) return null;
  if (candidates.length === 1) return Math.round(candidates[0].seconds / 60);
  const rustIndex = html.search(/\bRust\b/i);
  if (rustIndex < 0) return null;
  candidates.sort((a, b) => Math.abs(a.index - rustIndex) - Math.abs(b.index - rustIndex));
  return Math.round(candidates[0].seconds / 60);
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(body);
}

function cors(req, res) {
  const origin = req.headers.origin;
  // La extensión se ejecuta como content script dentro de BattleMetrics,
  // por lo que Chrome puede enviar el origen de la página y no el de la extensión.
  // Solo autorizamos el origen exacto de BattleMetrics, además de los configurados.
  const allowed = !origin ||
    ALLOWED_ORIGINS.has(origin) ||
    origin === "https://www.battlemetrics.com" ||
    origin.startsWith("chrome-extension://");
  if (origin && allowed) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
  }
  return allowed;
}

function rateLimit(req) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = buckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= WINDOW_MS) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (buckets.size > 2000) {
    for (const [key, value] of buckets) if (now - value.start >= WINDOW_MS) buckets.delete(key);
  }
  return bucket.count <= MAX_REQUESTS_PER_WINDOW;
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new Error("El cuerpo de la solicitud supera el límite permitido.");
  }
  return raw ? JSON.parse(raw) : {};
}

async function parseMcpResponse(response) {
  const raw = await response.text();
  if (!response.ok) throw new Error("MetaBot respondió HTTP " + response.status + (raw ? ": " + raw.slice(0, 400) : ""));
  if (!raw) return {};
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    const dataLines = raw.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim());
    for (let i = dataLines.length - 1; i >= 0; i--) {
      if (!dataLines[i] || dataLines[i] === "[DONE]") continue;
      try { return JSON.parse(dataLines[i]); } catch {}
    }
    throw new Error("MetaBot devolvió un flujo MCP sin una respuesta JSON reconocible.");
  }
  try { return JSON.parse(raw); }
  catch { throw new Error("MetaBot devolvió una respuesta que no es JSON."); }
}

async function mcpRequest(method, params, sessionId, id = 1) {
  const headers = {
    "content-type": "application/json",
    "accept": "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-03-26"
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }),
    signal: AbortSignal.timeout(25_000)
  });
  const nextSession = response.headers.get("mcp-session-id") || sessionId;
  return { message: await parseMcpResponse(response), sessionId: nextSession };
}

async function withMcpSession(work) {
  const init = await mcpRequest("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "RustLogix", version: "1.0.0" }
  }, null, 1);
  if (init.message?.error) throw new Error(init.message.error.message || "No se pudo iniciar la sesión MCP.");
  const sessionId = init.sessionId;
  const headers = {
    "content-type": "application/json",
    "accept": "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-03-26"
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  const notification = await fetch(MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    signal: AbortSignal.timeout(15_000)
  });
  if (!notification.ok) throw new Error("MetaBot no aceptó la inicialización MCP (HTTP " + notification.status + ").");
  return work(sessionId);
}

async function getTools() {
  return withMcpSession(async sessionId => {
    const result = await mcpRequest("tools/list", {}, sessionId, 2);
    if (result.message?.error) throw new Error(result.message.error.message || "No se pudieron listar las herramientas.");
    return result.message?.result?.tools || [];
  });
}

async function callTool(name, args) {
  return withMcpSession(async sessionId => {
    const list = await mcpRequest("tools/list", {}, sessionId, 2);
    const tools = list.message?.result?.tools || [];
    const tool = tools.find(item => item.name === name);
    if (!tool) throw new Error("La herramienta solicitada no está disponible en MetaBot.");
    const called = await mcpRequest("tools/call", { name, arguments: args || {} }, sessionId, 3);
    if (called.message?.error) throw new Error(called.message.error.message || "La consulta a MetaBot falló.");
    return { tool: name, result: called.message?.result ?? null };
  });
}

const server = http.createServer(async (req, res) => {
  if (!cors(req, res)) return send(res, 403, { error: "Origen no autorizado." });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url || "/", "http://localhost");
  // Datos de Overview leídos por la extensión desde una sesión legítima del navegador.
  if (req.method === "POST" && /^\/api\/players\/\d+\/overview-playtime$/.test(url.pathname)) {
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiados envíos. Espera un minuto." });
    try {
      const playerId = url.pathname.split("/")[3];
      const body = await readBody(req);
      const totalSeconds = Number(body.totalSeconds);
      if (!Number.isSafeInteger(totalSeconds) || totalSeconds <= 0 || totalSeconds > 100_000_000) {
        return send(res, 400, { error: "Tiempo total no válido." });
      }
      const record = {
        playerId,
        totalSeconds,
        totalRustPlaytime: Math.round(totalSeconds / 60),
        firstSeen: typeof body.firstSeen === "string" ? body.firstSeen : null,
        lastSeen: typeof body.lastSeen === "string" ? body.lastSeen : null,
        formatted: typeof body.formatted === "string" ? body.formatted.slice(0, 40) : null,
        source: "battlemetrics-browser",
        savedAt: Date.now()
      };
      battleMetricsOverviewCache.set(playerId, record);
      return send(res, 200, { ok: true, record });
    } catch (error) {
      return send(res, 400, { error: error?.message || "No se pudieron guardar las estadísticas." });
    }
  }

  if (req.method === "GET" && /^\/api\/players\/\d+\/overview-playtime$/.test(url.pathname)) {
    const playerId = url.pathname.split("/")[3];
    const record = battleMetricsOverviewCache.get(playerId);
    if (!record || Date.now() - record.savedAt > 24 * 60 * 60_000) {
      if (record) battleMetricsOverviewCache.delete(playerId);
      return send(res, 404, { error: "Todavía no hay estadísticas recibidas desde BattleMetrics." });
    }
    return send(res, 200, record);
  }

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { status: "ok", service: "rustlogix-metabot-api", timestamp: new Date().toISOString() });
  }


  if (req.method === "GET" && url.pathname === "/api/servers/suggest") {
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas consultas. Espera un minuto." });
    try {
      const query = String(url.searchParams.get("q") || "").trim();
      if (query.length < 2 || query.length > 100) return send(res, 200, { servers: [] });
      const token = process.env.BATTLEMETRICS_TOKEN;
      if (!token) return send(res, 503, { error: "Falta BATTLEMETRICS_TOKEN en Render." });
      const searchUrl = new URL("https://api.battlemetrics.com/servers");
      searchUrl.searchParams.set("filter[search]", query);
      searchUrl.searchParams.set("filter[game]", "rust");
      searchUrl.searchParams.set("page[size]", "8");
      const response = await fetch(searchUrl, { headers: { Authorization: "Bearer " + token, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        console.error("[SERVER AUTOCOMPLETE] BattleMetrics HTTP", response.status, detail);
        return send(res, response.status === 403 ? 503 : 502, { error: "No se pudieron cargar sugerencias de BattleMetrics (HTTP " + response.status + ")." });
      }
      const json = await response.json();
      const servers = (json.data || []).map(item => {
        const a = item.attributes || {};
        return { id: String(item.id), name: a.name || "Servidor Rust", ip: a.ip || a.address || "", port: a.port || null, players: a.players ?? null, maxPlayers: a.maxPlayers ?? null };
      });
      return send(res, 200, { servers });
    } catch (error) {
      console.error("[SERVER AUTOCOMPLETE]", error);
      return send(res, 502, { error: error?.message || "No se pudieron cargar los servidores." });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/servers/player-search") {
    console.log("[SERVER PLAYER SEARCH] Solicitud recibida");
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas búsquedas. Espera un minuto." });
    try {
      const body = await readBody(req);
      const serverQuery = String(body.server || "").trim();
      const playerQuery = String(body.player || "").trim();
      if (serverQuery.length < 2 || serverQuery.length > 180) {
        return send(res, 400, { error: "Introduce el nombre o la IP del servidor." });
      }
      const isSteamId = /^7656119\d{10}$/.test(playerQuery);
      if (!playerQuery || playerQuery.length > 100 || (!isSteamId && playerQuery.length < 2)) {
        return send(res, 400, { error: "Introduce un nombre de jugador o un SteamID64 válido." });
      }
      if (/^\d{17}$/.test(playerQuery) && !isSteamId) {
        return send(res, 400, { error: "El SteamID64 no tiene un formato válido." });
      }
      const bmToken = process.env.BATTLEMETRICS_TOKEN;
      if (!bmToken) return send(res, 503, { error: "Falta BATTLEMETRICS_TOKEN en Render." });
      const headers = { Authorization: "Bearer " + bmToken, Accept: "application/json" };
      // Aceptar URL de BattleMetrics (/servers/rust/ID), URL corta
      // (/servers/ID) o ID numérico; si hay ID consultamos directamente.
      const battleMetricsUrlMatch = serverQuery.match(/^https?:\/\/(?:www\.)?battlemetrics\.com\/servers\/(?:rust\/)?(\d+)\/?(?:[?#].*)?$/i);
      const directServerId = String(body.serverId || "").match(/^\d+$/)?.[0] || battleMetricsUrlMatch?.[1] ||
        (/^\d+$/.test(serverQuery) ? serverQuery : null);
      let serverJson;
      let serverResponse;
      if (directServerId) {
        serverResponse = await fetch(
          "https://api.battlemetrics.com/servers/" + encodeURIComponent(directServerId),
          { headers, signal: AbortSignal.timeout(9000) }
        );
      } else {
        const serverUrl = new URL("https://api.battlemetrics.com/servers");
        serverUrl.searchParams.set("filter[search]", serverQuery);
        serverUrl.searchParams.set("filter[game]", "rust");
        serverUrl.searchParams.set("page[size]", "30");
        serverResponse = await fetch(serverUrl, { headers, signal: AbortSignal.timeout(9000) });
      }
      if (!serverResponse.ok) {
        const detail = (await serverResponse.text()).slice(0, 350);
        return send(res, serverResponse.status === 403 ? 503 : 502, {
          error: serverResponse.status === 403
            ? "BattleMetrics no permite consultar servidores con el token actual (403)."
            : "No se pudo localizar el servidor en BattleMetrics (HTTP " + serverResponse.status + ").",
          detail
        });
      }
      serverJson = await serverResponse.json();
      const serverResources = directServerId
        ? (serverJson.data ? [serverJson.data] : [])
        : (serverJson.data || []);
      const serverRows = serverResources.map(item => {
        const a = item.attributes || {};
        return {
          id: String(item.id),
          name: a.name || "Servidor Rust",
          ip: a.ip || a.address || "",
          port: a.port || null,
          players: a.players ?? null,
          maxPlayers: a.maxPlayers ?? null,
          game: item.relationships?.game?.data?.id || null
        };
      }).filter(item => !item.game || String(item.game).toLowerCase() === "rust");
      const normalize = value => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
      const queryNorm = normalize(serverQuery);
      const exactServers = serverRows.filter(item =>
        normalize(item.name) === queryNorm ||
        normalize(item.ip) === queryNorm ||
        normalize(item.ip + (item.port ? ":" + item.port : "")) === queryNorm
      );
      const candidates = directServerId
        ? serverRows
        : (exactServers.length ? exactServers : serverRows);
      if (!candidates.length) {
        return send(res, 404, { error: "No se encontró ningún servidor Rust que coincida con ese nombre o IP." });
      }
      if (candidates.length > 1) {
        return send(res, 409, {
          error: "Hay varios servidores que coinciden. Escribe el nombre más completo o la IP para identificar uno.",
          servers: candidates.slice(0, 8).map(item => ({
            ...item,
            url: "https://www.battlemetrics.com/servers/" + encodeURIComponent(item.id)
          }))
        });
      }
      const selectedServer = candidates[0];
      // Si se introduce un SteamID64, primero obtenemos el nombre público
      // directamente desde Steam. BattleMetrics solo se consulta después,
      // dentro del historial del servidor seleccionado.
      let resolvedPlayerName = playerQuery;
      if (isSteamId) {
        const steamKey = process.env.STEAM_API_KEY;
        if (!steamKey) {
          return send(res, 503, { error: "Falta STEAM_API_KEY en las variables de Render para resolver el nombre del jugador en Steam." });
        }
        const steamUrl = new URL("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/");
        steamUrl.searchParams.set("key", steamKey);
        steamUrl.searchParams.set("steamids", playerQuery);
        const steamResponse = await fetch(steamUrl, { signal: AbortSignal.timeout(7000) });
        if (!steamResponse.ok) {
          return send(res, 502, { error: "Steam no pudo consultar ese perfil (HTTP " + steamResponse.status + ")." });
        }
        const steamJson = await steamResponse.json();
        resolvedPlayerName = steamJson?.response?.players?.[0]?.personaname || "";
        if (!resolvedPlayerName) {
          return send(res, 404, { error: "Steam no devolvió un nombre público para ese SteamID64. Comprueba que el perfil sea accesible." });
        }
      }

      let steamRustHours = null;
      let steamPlaytimeStatus = "unavailable";
      if (isSteamId) {
        try {
          const gamesUrl = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
          gamesUrl.searchParams.set("key", process.env.STEAM_API_KEY);
          gamesUrl.searchParams.set("steamid", playerQuery);
          gamesUrl.searchParams.set("include_appinfo", "false");
          gamesUrl.searchParams.set("include_played_free_games", "true");
          const gamesResponse = await fetch(gamesUrl, { signal: AbortSignal.timeout(7000) });
          if (gamesResponse.ok) {
            const gamesJson = await gamesResponse.json();
            const rustGame = (gamesJson?.response?.games || []).find(game => Number(game.appid) === 252490);
            if (rustGame && Number.isFinite(Number(rustGame.playtime_forever))) {
              steamRustHours = Math.round(Number(rustGame.playtime_forever) / 60 * 10) / 10;
              steamPlaytimeStatus = "available";
            } else if (gamesJson?.response?.game_count !== undefined) {
              steamPlaytimeStatus = "hidden_or_not_listed";
            }
          }
        } catch (error) {
          console.warn("[SERVER PLAYER SEARCH] Steam Rust hours unavailable:", error?.message || error);
        }
      }

      // Resolver primero el perfil de BattleMetrics por nombre exacto.
      const playerSearchUrl = new URL("https://api.battlemetrics.com/players");
      playerSearchUrl.searchParams.set("filter[search]", resolvedPlayerName);
      playerSearchUrl.searchParams.set("page[size]", "100");
      const playerSearchResponse = await fetch(playerSearchUrl, { headers, signal: AbortSignal.timeout(9000) });
      if (!playerSearchResponse.ok) {
        const detail = (await playerSearchResponse.text()).slice(0, 500);
        return send(res, playerSearchResponse.status === 403 ? 503 : 502, {
          error: playerSearchResponse.status === 403
            ? "BattleMetrics denegó la búsqueda del perfil del jugador (403)."
            : "No se pudo localizar el perfil del jugador en BattleMetrics (HTTP " + playerSearchResponse.status + ").",
          detail
        });
      }
      const playerSearchJson = await playerSearchResponse.json();
      const playerProfiles = (playerSearchJson?.data || []).filter(profile =>
        normalize(profile?.attributes?.name) === normalize(resolvedPlayerName)
      );
      if (!playerProfiles.length) {
        return send(res, 200, {
          server: { ...selectedServer, url: "https://www.battlemetrics.com/servers/" + encodeURIComponent(selectedServer.id) },
          playerQuery, resolvedPlayerName,
          searchType: isSteamId ? "steamid64_via_steam_name" : "name",
          windowMinutes: 60, sessionsChecked: 0, pagesRead: 0,
          historyMayBePartial: false, matches: [], playerProfileNotFound: true
        });
      }

      // Consultar sesiones directamente por perfil Y servidor. Las sesiones
      // activas no tienen stop; las cerradas solo cuentan si terminan en 60 min.
      const cutoff = Date.now() - 60 * 60_000;
      const sessions = [];
      const playersById = new Map();
      let pagesRead = 0;
      let historyMayBePartial = false;
      for (const profile of playerProfiles.slice(0, 10)) {
        const playerId = String(profile.id);
        playersById.set(playerId, profile);
        // BattleMetrics documenta el historial desde la relación del jugador.
        // No combinar filtros en /sessions: esa combinación devuelve HTTP 400.
        const sessionsUrl = new URL(
          "https://api.battlemetrics.com/players/" + encodeURIComponent(playerId) + "/relationships/sessions"
        );
        sessionsUrl.searchParams.set("include", "server");
        sessionsUrl.searchParams.set("version", "^0.1.0");
        sessionsUrl.searchParams.set("page[size]", "100");
        let nextUrl = sessionsUrl.toString();
        let profilePages = 0;
        while (nextUrl && profilePages < 3) {
          const parsedNext = new URL(nextUrl);
          if (parsedNext.origin !== "https://api.battlemetrics.com") throw new Error("BattleMetrics devolvió una paginación no válida.");
          const response = await fetch(parsedNext, { headers, signal: AbortSignal.timeout(9000) });
          if (!response.ok) {
            const detail = (await response.text()).slice(0, 700);
            console.error("[SERVER PLAYER SEARCH] Player session history HTTP", response.status, detail);
            return send(res, response.status === 403 ? 503 : 502, {
              error: response.status === 403
                ? "BattleMetrics denegó el historial de sesiones del jugador (403)."
                : "No se pudo consultar el historial del jugador en este servidor (HTTP " + response.status + ").",
              detail
            });
          }
          const page = await response.json();
          sessions.push(...(page.data || []));
          for (const resource of page.included || []) {
            if (resource.type === "player") playersById.set(String(resource.id), resource);
          }
          nextUrl = page.links?.next || null;
          profilePages++;
          pagesRead++;
          if (!(page.data || []).length) break;
        }
        if (nextUrl) historyMayBePartial = true;
      }
      const matches = [];
      const seenSessions = new Set();
      for (const session of sessions) {
        const attrs = session.attributes || {};
        const sessionServerId = session.relationships?.server?.data?.id || null;
        if (sessionServerId && String(sessionServerId) !== String(selectedServer.id)) continue;
        const playerId = session.relationships?.player?.data?.id || null;
        // El nombre se obtiene del recurso player incluido por BattleMetrics.
        // attributes.name de la sesión no es un campo garantizado.
        const includedPlayer = playerId ? playersById.get(String(playerId)) : null;
        const playerName = includedPlayer?.attributes?.name || attrs.name || "";
        if (!playerName) continue;
        // Tanto si se escribió un nombre como un SteamID64, se compara el
        // nombre público resuelto contra el nombre observado en ESTE servidor.
        const nameMatch = normalize(playerName) === normalize(resolvedPlayerName);
        if (!nameMatch) continue;
        const start = attrs.start || attrs.firstTime || null;
        const stop = attrs.stop || attrs.lastTime || null;
        const startMs = start ? Date.parse(start) : NaN;
        const stopMs = stop ? Date.parse(stop) : NaN;
        const active = !stop && Number.isFinite(startMs) && startMs <= Date.now() + 5 * 60_000;
        const activityMs = Number.isFinite(stopMs) ? stopMs : Number.isFinite(startMs) ? startMs : NaN;
        if (!active && (!Number.isFinite(activityMs) || activityMs < cutoff || activityMs > Date.now() + 5 * 60_000)) continue;
        const key = String(session.id);
        if (seenSessions.has(key)) continue;
        seenSessions.add(key);
        matches.push({
          sessionId: key,
          playerId: String(playerId),
          playerName,
          profileUrl: "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId),
          start: Number.isFinite(startMs) ? new Date(startMs).toISOString() : null,
          end: Number.isFinite(stopMs) ? new Date(stopMs).toISOString() : null,
          active,
          activityAt: Number.isFinite(activityMs) ? new Date(activityMs).toISOString() : null
        });
      }
      matches.sort((a, b) => Number(b.active) - Number(a.active) ||
        Date.parse(b.activityAt || b.start || 0) - Date.parse(a.activityAt || a.start || 0));
      const payload = {
        server: {
          ...selectedServer,
          url: "https://www.battlemetrics.com/servers/" + encodeURIComponent(selectedServer.id)
        },
        playerQuery,
        resolvedPlayerName,
        searchType: isSteamId ? "steamid64_via_steam_name" : "name",
        steamId: isSteamId ? playerQuery : null,
        steamRustHours,
        steamPlaytimeStatus,
        windowMinutes: 60,
        sessionsChecked: sessions.length,
        pagesRead,
        historyMayBePartial,
        matches
      };
      return send(res, 200, payload);
    } catch (error) {
      console.error("[SERVER PLAYER SEARCH]", error);
      return send(res, 502, {
        error: error?.name === "TimeoutError"
          ? "BattleMetrics tardó demasiado en responder. Inténtalo de nuevo."
          : (error.message || "No se pudo completar la búsqueda en ese servidor.")
      });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/players/search") {
    console.log("[PLAYER SEARCH] Solicitud recibida");
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas búsquedas. Espera un minuto e inténtalo de nuevo." });
    try {
      const body = await readBody(req);
      const steamId = String(body.steamid || "").trim();
      const cached = playerSearchCache.get(steamId);
      if (cached && Date.now() - cached.savedAt < PLAYER_SEARCH_CACHE_MS) {
        return send(res, 200, cached.payload);
      }
      if (cached) playerSearchCache.delete(steamId);
      if (!/^7656119\d{10}$/.test(steamId)) {
        return send(res, 400, { error: "Introduce un SteamID64 válido de 17 dígitos." });
      }
      const steamKey = process.env.STEAM_API_KEY;
      const bmToken = process.env.BATTLEMETRICS_TOKEN;
      if (!steamKey || !bmToken) {
        return send(res, 503, { error: "El buscador aún no está configurado. Faltan STEAM_API_KEY o BATTLEMETRICS_TOKEN en las variables de Render." });
      }

      const steamUrl = new URL("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/");
      steamUrl.searchParams.set("key", steamKey);
      steamUrl.searchParams.set("steamids", steamId);
      const steamResponse = await fetch(steamUrl, { signal: AbortSignal.timeout(5000) });
      if (!steamResponse.ok) throw new Error("Steam respondió HTTP " + steamResponse.status + ".");
      const steamJson = await steamResponse.json();
      const steamPlayer = steamJson?.response?.players?.[0];
      if (!steamPlayer?.personaname) return send(res, 404, { error: "Steam no devolvió un perfil público para ese ID." });

      let steamRustHours = null;
      let steamPlaytimeStatus = "unavailable";
      try {
        const gamesUrl = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
        gamesUrl.searchParams.set("key", steamKey);
        gamesUrl.searchParams.set("steamid", steamId);
        gamesUrl.searchParams.set("include_appinfo", "false");
        gamesUrl.searchParams.set("include_played_free_games", "true");
        const gamesResponse = await fetch(gamesUrl, { signal: AbortSignal.timeout(5000) });
        if (gamesResponse.ok) {
          const gamesJson = await gamesResponse.json();
          const rustGame = (gamesJson?.response?.games || []).find(game => Number(game.appid) === 252490);
          if (rustGame && Number.isFinite(Number(rustGame.playtime_forever))) {
            steamRustHours = Math.round((Number(rustGame.playtime_forever) / 60) * 10) / 10;
            steamPlaytimeStatus = "available";
          } else if (gamesJson?.response?.game_count !== undefined) {
            steamPlaytimeStatus = "hidden_or_not_listed";
          }
        }
      } catch (playtimeError) {
        console.warn("Steam Rust playtime unavailable:", playtimeError?.message || playtimeError);
      }

      const bmHeaders = { Authorization: "Bearer " + bmToken, Accept: "application/json" };
      const searchUrl = new URL("https://api.battlemetrics.com/players");
      searchUrl.searchParams.set("filter[search]", steamPlayer.personaname);
      searchUrl.searchParams.set("page[size]", "100");
      const bmResponse = await fetch(searchUrl, { headers: bmHeaders, signal: AbortSignal.timeout(7000) });
      if (bmResponse.status === 403) {
        return send(res, 503, { error: "BattleMetrics rechazó la consulta (403). La búsqueda global de jugadores requiere una suscripción y permisos API compatibles." });
      }
      if (!bmResponse.ok) throw new Error("BattleMetrics respondió HTTP " + bmResponse.status + ".");
      const bmJson = await bmResponse.json();
      const exactMatches = (bmJson?.data || []).filter(player =>
        String(player?.attributes?.name || "").trim().toLocaleLowerCase() ===
        String(steamPlayer.personaname).trim().toLocaleLowerCase()
      ).slice(0, 10);

      const results = exactMatches.map(player => ({
        id: String(player.id),
        name: player.attributes?.name || "Jugador",
        profileUrl: "https://www.battlemetrics.com/players/" + encodeURIComponent(player.id),
        servers: null
      }));

      const payload = {
        steam: {
          id: steamPlayer.steamid,
          name: steamPlayer.personaname,
          avatar: steamPlayer.avatarfull || steamPlayer.avatarmedium || steamPlayer.avatar || "",
          profileUrl: steamPlayer.profileurl,
          rustHours: steamRustHours,
          playtimeStatus: steamPlaytimeStatus
        },
        matches: results,
        exactMatch: true
      };
      playerSearchCache.set(steamId, { savedAt: Date.now(), payload });
      if (playerSearchCache.size > 500) {
        for (const [key, value] of playerSearchCache) {
          if (Date.now() - value.savedAt >= PLAYER_SEARCH_CACHE_MS) playerSearchCache.delete(key);
        }
      }
      return send(res, 200, payload);
    } catch (error) {
      console.error("Player search:", error);
      return send(res, 502, { error: error?.name === "TimeoutError" ? "BattleMetrics está tardando demasiado. La búsqueda se canceló; inténtalo de nuevo más tarde." : (error.message || "No se pudo completar la búsqueda.") });
    }
  }

  if (req.method === "GET" && /^\/api\/players\/[^/]+\/servers$/.test(url.pathname)) {
    const requestedPlayerId = url.pathname.split("/")[3];
    console.log("[PLAYER SERVERS] Solicitud recibida para BattleMetrics:", requestedPlayerId);
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas búsquedas. Espera un minuto e inténtalo de nuevo." });
    try {
      const bmToken = process.env.BATTLEMETRICS_TOKEN;
      if (!bmToken) return send(res, 503, { error: "Falta BATTLEMETRICS_TOKEN en Render." });
      const playerId = requestedPlayerId;
      if (!/^\d+$/.test(playerId)) return send(res, 400, { error: "ID de BattleMetrics no válido." });
      const headers = { Authorization: "Bearer " + bmToken, Accept: "application/json" };

      // Datos de la ficha pública del jugador, flags y notas disponibles para el token.
      const playerUrl = "https://api.battlemetrics.com/players/" + encodeURIComponent(playerId);
      const playerOverviewUrl = new URL(playerUrl);
      // La ficha de BattleMetrics entrega el tiempo jugado en los metadatos
      // de la relación jugador-servidor, no necesariamente en included.server.
      playerOverviewUrl.searchParams.set("include", "server");
      const profileRequests = await Promise.allSettled([
        // Perfil base por separado: conserva los atributos First Seen / Last Seen.
        fetch(playerUrl, {
          headers, signal: AbortSignal.timeout(9000)
        }),
        // Datos incluidos de servidores/juegos para intentar calcular el tiempo de Rust.
        fetch(playerOverviewUrl, {
          headers, signal: AbortSignal.timeout(9000)
        }),
        Promise.resolve(null),
        Promise.resolve(null)
      ]);
      async function settledJson(result) {
        // Algunas consultas opcionales se omiten para reducir el consumo
        // del límite de BattleMetrics; también pueden llegar como null.
        if (!result || result.status !== "fulfilled" || !result.value || !result.value.ok) return null;
        try { return await result.value.json(); } catch { return null; }
      }
      const [profileJson, aggregateJson, flagsJson, notesJson] = await Promise.all(profileRequests.map(settledJson));
      console.log("[PLAYER SERVERS] BattleMetrics response statuses:", playerId,
        profileRequests.map((result, index) => ({
          request: ["profile", "aggregate", "flags", "notes"][index],
          status: result?.status === "fulfilled" ? (result.value ? result.value.status : "no-response") : "rejected",
          ok: result?.status === "fulfilled" ? Boolean(result.value?.ok) : false
        })));
      if (profileRequests[1]?.status === "fulfilled" && profileRequests[1].value && !profileRequests[1].value.ok) {
        const aggregateError = await profileRequests[1].value.text().catch(() => "");
        console.warn("[PLAYER SERVERS] BattleMetrics aggregate error:", playerId,
          aggregateError.slice(0, 700));
      }
      const profileAttributes = profileJson?.data?.attributes || {};

      // Total consolidado de Rust desde el endpoint time-played-statistics
      // que utiliza BattleMetrics para construir el Overview del jugador.
      let totalRustPlaytime = null;
      let overviewHtmlStatus = "not_checked";
      let rustStatisticsResource = null;
      try {
        const stopDate = new Date();
        stopDate.setUTCHours(0, 0, 0, 0);
        const startDate = new Date(stopDate);
        startDate.setUTCDate(startDate.getUTCDate() - 30);
        const statisticsUrl = new URL(
          "https://www.battlemetrics.com/_api/players/" + encodeURIComponent(playerId) + "/time-played-statistics"
        );
        statisticsUrl.searchParams.set("start", startDate.toISOString());
        statisticsUrl.searchParams.set("stop", stopDate.toISOString());
        const statisticsResponse = await fetch(statisticsUrl, {
          headers: {
            ...headers,
            "Accept": "application/json",
            "Referer": "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId)
          },
          signal: AbortSignal.timeout(12000)
        });
        overviewHtmlStatus = statisticsResponse.status;
        if (statisticsResponse.ok) {
          const statisticsJson = await statisticsResponse.json();
          rustStatisticsResource = (statisticsJson?.data || []).find(item =>
            item?.type === "playerTimePlayedStatistics" &&
            String(item?.id) === playerId + ":rust"
          ) || null;
          const timePlayedSeconds = Number(rustStatisticsResource?.attributes?.timePlayed);
          if (Number.isFinite(timePlayedSeconds) && timePlayedSeconds >= 0) {
            totalRustPlaytime = Math.round(timePlayedSeconds / 60);
          }
          console.log("[PLAYER SERVERS] BattleMetrics time-played-statistics:", playerId, {
            status: statisticsResponse.status,
            resourceFound: Boolean(rustStatisticsResource),
            resourceId: rustStatisticsResource?.id || null,
            timePlayedSeconds: Number.isFinite(timePlayedSeconds) ? timePlayedSeconds : null,
            totalRustPlaytimeMinutes: totalRustPlaytime
          });
        } else {
          const errorBody = await statisticsResponse.text().catch(() => "");
          console.warn("[PLAYER SERVERS] BattleMetrics time-played-statistics unavailable:", playerId, {
            status: statisticsResponse.status,
            body: errorBody.slice(0, 500)
          });
        }
      } catch (statisticsError) {
        overviewHtmlStatus = statisticsError?.name === "TimeoutError" ? "timeout" : (statisticsError?.message || "error");
        console.warn("[PLAYER SERVERS] BattleMetrics time-played-statistics failed:", playerId, overviewHtmlStatus);
      }

      // Horas de Rust de los últimos 7 días, calculadas por BattleMetrics.
      let weekRustPlaytime = null;
      try {
        const weekStop = new Date();
        const weekStart = new Date(weekStop.getTime() - 7 * 24 * 60 * 60 * 1000);
        const weekUrl = new URL("https://www.battlemetrics.com/_api/players/" + encodeURIComponent(playerId) + "/time-played-statistics");
        weekUrl.searchParams.set("start", weekStart.toISOString());
        weekUrl.searchParams.set("stop", weekStop.toISOString());
        const weekResponse = await fetch(weekUrl, {
          headers: { ...headers, "Accept": "application/json", "Referer": "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId) },
          signal: AbortSignal.timeout(9000)
        });
        if (weekResponse.ok) {
          const weekJson = await weekResponse.json();
          const weekResource = (weekJson?.data || []).find(item =>
            item?.type === "playerTimePlayedStatistics" && String(item?.id) === playerId + ":rust"
          );
          const seconds = Number(weekResource?.attributes?.timePlayed);
          if (Number.isFinite(seconds) && seconds >= 0) weekRustPlaytime = Math.round(seconds / 3600 * 10) / 10;
        }
      } catch (error) {
        console.warn("[PLAYER SERVERS] Weekly Rust playtime unavailable:", playerId, error?.message || error);
      }

      // BattleMetrics incluye cada servidor con la relación game y el tiempo del jugador en meta.timePlayed.
      // El game ID "rust" viene directamente en server.relationships.game.data.id.
      let included = [...(aggregateJson?.included || [])];
      let nextAggregatePage = aggregateJson?.links?.next || null;
      let aggregatePagesRead = 1;
      while (nextAggregatePage && aggregatePagesRead < 10) {
        const nextUrl = typeof nextAggregatePage === "string" ? nextAggregatePage : nextAggregatePage.href;
        if (!nextUrl) break;
        try {
          const pageResponse = await fetch(nextUrl, { headers, signal: AbortSignal.timeout(7000) });
          if (!pageResponse.ok) break;
          const pageJson = await pageResponse.json();
          included.push(...(pageJson?.included || []));
          nextAggregatePage = pageJson?.links?.next || null;
          aggregatePagesRead += 1;
        } catch (pageError) {
          console.warn("BattleMetrics server page unavailable:", playerId, pageError?.message || pageError);
          break;
        }
      }
      const aggregateHasMorePages = Boolean(nextAggregatePage);

      // Obtener la relación completa de servidores del jugador. El include=server
      // puede traer una colección incompleta; la relación paginada permite comprobar
      // cuántos servidores están realmente asociados al perfil.
      const relationshipServerIds = new Set();
      let relationshipPagesRead = 0;
      let relationshipHasMorePages = false;
      let relationshipError = null;
      try {
        const relationshipUrl = new URL(
          "https://api.battlemetrics.com/players/" +
          encodeURIComponent(playerId) +
          "/relationships/servers"
        );
        relationshipUrl.searchParams.set("page[size]", "100");
        let nextRelationshipUrl = relationshipUrl.toString();
        while (nextRelationshipUrl && relationshipPagesRead < 50) {
          const relationshipResponse = await fetch(nextRelationshipUrl, {
            headers, signal: AbortSignal.timeout(9000)
          });
          if (!relationshipResponse.ok) {
            relationshipError = "HTTP " + relationshipResponse.status + ": " +
              (await relationshipResponse.text().catch(() => "")).slice(0, 500);
            break;
          }
          const relationshipJson = await relationshipResponse.json();
          for (const relation of relationshipJson?.data || []) {
            if (relation?.type === "server" && relation.id) {
              relationshipServerIds.add(String(relation.id));
            }
          }
          relationshipPagesRead += 1;
          const next = relationshipJson?.links?.next || null;
          nextRelationshipUrl = typeof next === "string" ? next : (next?.href || null);
        }
        relationshipHasMorePages = Boolean(nextRelationshipUrl);
      } catch (relationshipFetchError) {
        relationshipError = relationshipFetchError?.message || String(relationshipFetchError);
      }

      const bmServersForPlaytime = new Map(included
        .filter(item => item.type === "server")
        .map(item => [String(item.id), item]));

      // Completar únicamente los servidores que la relación lista pero que no
      // llegaron dentro de included.server. El endpoint individual devuelve
      // playerServerInformation.meta.timePlayed para ese jugador y servidor.
      const missingRelationshipServerIds = [...relationshipServerIds]
        .filter(serverId => !bmServersForPlaytime.has(serverId));
      let relationshipServerDetailsFetched = 0;
      const detailQueue = [...missingRelationshipServerIds];
      const detailWorkers = Array.from({ length: 8 }, async () => {
        while (detailQueue.length) {
          const serverId = detailQueue.shift();
          try {
            const detailResponse = await fetch(
              "https://api.battlemetrics.com/players/" +
              encodeURIComponent(playerId) + "/servers/" + encodeURIComponent(serverId),
              { headers, signal: AbortSignal.timeout(9000) }
            );
            if (!detailResponse.ok) continue;
            const detailJson = await detailResponse.json();
            const detail = detailJson?.data;
            if (!detail || detail.type !== "playerServerInformation") continue;
            const serverResource = {
              type: "server",
              id: String(serverId),
              attributes: {},
              relationships: { game: { data: { type: "game", id: detail.relationships?.game?.data?.id || "unknown" } } },
              meta: detail.attributes || {}
            };
            // El endpoint de detalle no siempre incluye el juego; lo resolvemos
            // mediante el recurso server si hace falta.
            if (!serverResource.relationships.game.data.id ||
                serverResource.relationships.game.data.id === "unknown") {
              const serverResponse = await fetch(
                "https://api.battlemetrics.com/servers/" + encodeURIComponent(serverId),
                { headers, signal: AbortSignal.timeout(7000) }
              );
              if (serverResponse.ok) {
                const serverJson = await serverResponse.json();
                serverResource.relationships.game.data.id =
                  serverJson?.data?.relationships?.game?.data?.id || "unknown";
                serverResource.attributes.name = serverJson?.data?.attributes?.name || "Servidor";
              }
            }
            bmServersForPlaytime.set(String(serverId), serverResource);
            relationshipServerDetailsFetched += 1;
          } catch {}
        }
      });
      await Promise.all(detailWorkers);
      const rustServers = [...bmServersForPlaytime.entries()]
        .filter(([, server]) => String(server.relationships?.game?.data?.id || "").toLowerCase() === "rust");
      const rustServerIds = rustServers.map(([serverId]) => serverId);
      const validRustTimes = rustServers
        .map(([, server]) => Number(server.meta?.timePlayed))
        .filter(seconds => Number.isFinite(seconds) && seconds >= 0);
      const relationshipCoverageComplete = relationshipServerIds.size > 0 &&
        !relationshipHasMorePages &&
        [...relationshipServerIds].every(serverId => bmServersForPlaytime.has(serverId));
      const allRustTimesAvailable = rustServers.length > 0 &&
        validRustTimes.length === rustServers.length &&
        relationshipCoverageComplete;
      // No sobrescribir el total consolidado de time-played-statistics
      // con la suma de servidores: pueden existir diferencias históricas.
      // El tiempo de included.server es una suma parcial y NO representa el total
      // mostrado por BattleMetrics. Solo usamos el valor extraído del Overview.
      const serverRelations = [];
      const rustSeconds = validRustTimes.reduce((sum, seconds) => sum + seconds, 0);
      const rustServerRecords = validRustTimes.length;
      // Si BattleMetrics no entrega el total de Overview, mostrar la suma de
      // los tiempos registrados en los servidores Rust como estimación.
      if (totalRustPlaytime === null && validRustTimes.length > 0) {
        totalRustPlaytime = Math.round(rustSeconds / 60);
      }

      // Diagnóstico puntual para comprobar si BattleMetrics expone el total
      // histórico completo por servidor fuera de la relación incluida.
      if (rustServerIds.length) {
        // Ejecutar la prueba con cualquier jugador consultado, no solo Lysdexic.
        // Se usa un servidor Rust real incluido en la respuesta de este jugador.
        const probeServerId = rustServerIds[0];
        const historyUrl = new URL(
          "https://api.battlemetrics.com/players/" +
          encodeURIComponent(playerId) +
          "/time-played-history/" +
          encodeURIComponent(probeServerId)
        );
        // BattleMetrics solo acepta fechas de inicio dentro de los últimos 90 días.
        // Usamos 89 días para evitar rechazos por desfase horario o límites exactos.
        // Este endpoint permite validar el historial reciente, pero no se asume que
        // represente por sí solo el tiempo de juego acumulado de toda la vida.
        const historyStop = new Date();
        const historyStart = new Date(historyStop.getTime() - 89 * 24 * 60 * 60 * 1000);
        historyUrl.searchParams.set("start", historyStart.toISOString());
        historyUrl.searchParams.set("stop", historyStop.toISOString());
        const probePaths = [
          "/players/" + encodeURIComponent(playerId) + "/servers/" + encodeURIComponent(probeServerId),
          historyUrl.pathname + historyUrl.search
        ];
        const probeResults = await Promise.all(probePaths.map(async path => {
          try {
            const response = await fetch("https://api.battlemetrics.com" + path, {
              headers, signal: AbortSignal.timeout(7000)
            });
            const rawBody = await response.text().catch(() => "");
            let body = null;
            try { body = rawBody ? JSON.parse(rawBody) : null; } catch {}
            const resource = body?.data || {};
            return {
              path,
              status: response.status,
              errorBody: response.ok ? null : rawBody.slice(0, 1800),
              dataType: resource.type || null,
              dataKeys: Object.keys(resource),
              attributesKeys: Object.keys(resource.attributes || {}),
              meta: resource.meta || null,
              attributesJson: JSON.stringify(resource.attributes || {}),
              responseJson: JSON.stringify(body || {}).slice(0, 12000),
              firstIncluded: body?.included?.[0] ? {
                type: body.included[0].type,
                keys: Object.keys(body.included[0]),
                attributesJson: JSON.stringify(body.included[0].attributes || {}),
                meta: body.included[0].meta || null
              } : null,
              links: body?.links || null
            };
          } catch (error) {
            return { path, error: error?.message || String(error) };
          }
        }));
        console.log("[PLAYER SERVERS] BattleMetrics lifetime-time probe:", playerId, {
          serverId: probeServerId,
          includedTimePlayedSeconds: rustServers.find(([id]) => id === probeServerId)?.[1]?.meta?.timePlayed ?? null,
          endpoints: probeResults
        });
      }
      console.log("[PLAYER SERVERS] Rust playtime diagnostics:", playerId, {
        dataRelationshipKeys: Object.keys(aggregateJson?.data?.relationships || {}),
        dataRelationshipPreview: aggregateJson?.data?.relationships || {},
        includedCount: included.length,
        includedTypes: [...new Set(included.map(item => item.type))],
        includedServerCount: bmServersForPlaytime.size,
        firstIncludedServer: included.find(item => item.type === "server") || null,
        firstServerGameRelationship: JSON.stringify(included.find(item => item.type === "server")?.relationships?.game || null),
        includedServerGameRelationships: included.filter(item => item.type === "server").slice(0, 10).map(item => ({ id: item.id, game: item.relationships?.game || null, meta: item.meta || null })),
        includedGameIds: [...new Set(included.filter(item => item.type === "server").map(item => String(item.relationships?.game?.data?.id || "")))],
        rustGameIds: ["rust"],
        serverRelationshipCount: 0,
        rustServerCount: rustServerIds.length,
        aggregatePagesRead,
        aggregateHasMorePages,
        rustServerTimesAvailable: validRustTimes.length,
        totalRustPlaytimeFromIncluded: totalRustPlaytime,
        candidateRustPlaytimeSeconds: rustSeconds,
        candidateRustPlaytimeMinutes: Math.round(rustSeconds / 60),
        candidateRustPlaytimeFormatted: Math.floor(rustSeconds / 3600) + ":" + String(Math.floor((rustSeconds % 3600) / 60)).padStart(2, "0"),
        aggregateIncludedComplete: !aggregateHasMorePages,
        relationshipServerCount: relationshipServerIds.size,
        relationshipPagesRead,
        relationshipHasMorePages,
        relationshipCoverageComplete,
        relationshipServerDetailsFetched,
        relationshipError
      });

      const browserOverview = battleMetricsOverviewCache.get(playerId);
      if (browserOverview && Date.now() - browserOverview.savedAt <= 24 * 60 * 60_000) {
        totalRustPlaytime = browserOverview.totalRustPlaytime;
        console.log("[PLAYER SERVERS] BattleMetrics Overview supplied by browser extension:", playerId, {
          totalSeconds: browserOverview.totalSeconds,
          formatted: browserOverview.formatted
        });
      }

      // Si el endpoint consolidado no responde, no inventamos el total sumando servidores.
      console.log("[PLAYER SERVERS] BattleMetrics Overview extraction status:", playerId, {
        status: overviewHtmlStatus,
        totalRustPlaytimeMinutes: totalRustPlaytime
      });

      const profileFlags = (flagsJson?.data || []).map(item => ({
        name: item.attributes?.name || item.attributes?.label || item.attributes?.description || "Flag"
      }));
      const profileNotes = (notesJson?.data || []).map(item => ({
        text: item.attributes?.note || item.attributes?.content || item.attributes?.text || ""
      })).filter(item => item.text);

      // BattleMetrics JSON:API sessions endpoint. Avoid sort parameters here:
      // unsupported sort fields cause HTTP 400 on some API versions.
      const filteredUrl = new URL("https://api.battlemetrics.com/sessions");
      filteredUrl.searchParams.set("filter[players]", playerId);
      filteredUrl.searchParams.set("version", "^0.1.0");
      filteredUrl.searchParams.set("include", "server");
      filteredUrl.searchParams.set("page[size]", "100");

      const relationshipUrl = new URL("https://api.battlemetrics.com/players/" + encodeURIComponent(playerId) + "/relationships/sessions");
      relationshipUrl.searchParams.set("include", "server");
      relationshipUrl.searchParams.set("page[size]", "100");

      let json = null;
      let lastStatus = 502;
      const attempts = [];
      for (const [label, sessionsUrl] of [["sessions-filter", filteredUrl], ["player-relationships", relationshipUrl]]) {
        const response = await fetch(sessionsUrl, { headers, signal: AbortSignal.timeout(10000) });
        if (!response.ok) {
          lastStatus = response.status;
          const detail = (await response.text()).slice(0, 500);
          attempts.push({ endpoint: label, status: response.status, detail });
          continue;
        }
        const candidate = await response.json();
        attempts.push({ endpoint: label, status: response.status, records: (candidate?.data || []).length });
        json = candidate;
        if ((candidate?.data || []).length) break;
      }
      if (!json) {
        return send(res, lastStatus, {
          error: lastStatus === 403
            ? "BattleMetrics denegó el historial (403)."
            : "BattleMetrics rechazó las consultas de historial (HTTP " + lastStatus + ").",
          attempts
        });
      }

      const allSessions = [...(json?.data || [])];
      const includedServers = [...(json?.included || [])];
      let nextPage = json?.links?.next || null;
      let pagesRead = 1;
      while (nextPage && pagesRead < 8) {
        const nextUrl = typeof nextPage === "string" ? nextPage : nextPage.href;
        if (!nextUrl) break;
        const pageResponse = await fetch(nextUrl, { headers, signal: AbortSignal.timeout(3500) });
        if (!pageResponse.ok) break;
        const pageJson = await pageResponse.json();
        allSessions.push(...(pageJson?.data || []));
        includedServers.push(...(pageJson?.included || []));
        nextPage = pageJson?.links?.next || null;
        pagesRead += 1;
        if (!(pageJson?.data || []).length) break;
      }
      const playtimePartial = Boolean(nextPage);
      const profile = {
        // Primera fecha en que BattleMetrics registró una sesión observable.
        // createdAt es la creación del perfil, no necesariamente la primera vez visto.
        firstSeen: null,
        lastSeen: profileAttributes.updatedAt || null,
        private: Boolean(profileAttributes.private),
        positiveMatch: profileAttributes.positiveMatch ?? null,
        flags: profileFlags,
        notes: profileNotes
      };

      // Si BattleMetrics no incluye createdAt/updatedAt en la ficha,
      // reconstruimos las fechas observadas desde el historial de sesiones.
      const observedStarts = allSessions
        .map(session => session?.attributes?.start || session?.attributes?.firstTime)
        .filter(value => value && Number.isFinite(Date.parse(value)))
        .map(value => Date.parse(value));
      if (observedStarts.length) {
        profile.firstSeen = new Date(Math.min(...observedStarts)).toISOString();
      }
      const observedLasts = allSessions
        .flatMap(session => {
          const a = session?.attributes || {};
          return [a.stop, a.lastTime, a.start, a.firstTime];
        })
        .filter(value => value && Number.isFinite(Date.parse(value)))
        .map(value => Date.parse(value));
      if (!profile.lastSeen && observedLasts.length) {
        profile.lastSeen = new Date(Math.max(...observedLasts)).toISOString();
      }

      const sessionSeconds = allSessions.reduce((total, session) => {
        const attributes = session?.attributes || {};
        const start = attributes.start || attributes.firstTime;
        const stop = attributes.stop || attributes.lastTime;
        const explicitDuration = Number(attributes.duration);
        if (Number.isFinite(explicitDuration) && explicitDuration > 0) return total + explicitDuration;
        if (!start) return total;
        const startMs = Date.parse(start);
        const stopMs = stop ? Date.parse(stop) : Date.now();
        return Number.isFinite(startMs) && Number.isFinite(stopMs) && stopMs > startMs
          ? total + (stopMs - startMs) / 1000
          : total;
      }, 0);
      const totalPlaytimeHours = Math.round((sessionSeconds / 3600) * 10) / 10;

      const rustPlaytimeStatus = totalRustPlaytime !== null
        ? "estimated"
        : (aggregateJson?.data && rustServerIds.length === 0 ? "no_rust_servers" : "unavailable");

      if (!allSessions.length) return send(res, 200, {
        profile, servers: [], totalPlaytimeHours: null, totalRustPlaytime,
        rustServerCount: rustServerIds.length, rustPlaytimeStatus, weekRustPlaytime,
        sessionCount: 0, playtimePartial: false,
        gameTime: null,
        message: "BattleMetrics no registra sesiones públicas para este perfil."
      });

      const names = new Map(includedServers
        .filter(item => item.type === "server")
        .map(item => [String(item.id), item.attributes?.name || "Servidor sin nombre"]));
      const latestByServer = new Map();
      for (const session of allSessions) {
        const serverId = session?.relationships?.server?.data?.id;
        if (!serverId) continue;
        const attributes = session?.attributes || {};
        const stop = attributes.stop || attributes.lastTime || null;
        const start = attributes.start || attributes.firstTime || null;
        const lastSeen = stop || start;
        const parsedTime = lastSeen ? Date.parse(lastSeen) : 0;
        const previous = latestByServer.get(String(serverId));
        if (!previous || parsedTime > previous.sortTime) {
          latestByServer.set(String(serverId), {
            id: String(serverId),
            name: names.get(String(serverId)) || "Servidor " + serverId,
            url: "https://www.battlemetrics.com/servers/" + encodeURIComponent(serverId),
            lastSeen: lastSeen && !Number.isNaN(parsedTime) ? new Date(parsedTime).toISOString() : null,
            active: !stop && Boolean(start),
            sortTime: Number.isNaN(parsedTime) ? 0 : parsedTime
          });
        }
      }
      const servers = [...latestByServer.values()]
        .sort((a, b) => Number(b.active) - Number(a.active) || b.sortTime - a.sortTime)
        .slice(0, 3)
        .map(({ sortTime, ...server }) => server);
      const latestSession = allSessions.reduce((latest, session) => {
        const a = session?.attributes || {};
        const value = a.stop || a.lastTime || a.start || a.firstTime || null;
        const time = value ? Date.parse(value) : 0;
        return time > (latest?.time || 0) ? { value, time } : latest;
      }, null);
      if (latestSession?.value) profile.lastSeen = new Date(latestSession.time).toISOString();
      // La suma de sesiones consultables no equivale al total histórico que muestra
      // la ficha pública de BattleMetrics. No se presenta como total de juego.
      return send(res, 200, {
        profile, servers, totalPlaytimeHours: null, totalRustPlaytime,
        rustServerCount: rustServerIds.length, rustPlaytimeStatus, weekRustPlaytime,
        sessionCount: allSessions.length,
        playtimePartial: Boolean(nextPage), gameTime: null
      });
    } catch (error) {
      return send(res, 502, { error: error?.name === "TimeoutError" ? "La consulta de servidores tardó demasiado." : (error.message || "Error al consultar servidores.") });
    }
  }


  if (!url.pathname.startsWith("/api/metabot/")) return send(res, 404, { error: "Ruta no encontrada." });
  if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas consultas. Espera un minuto e inténtalo de nuevo." });

  try {
    if (req.method === "GET" && url.pathname === "/api/metabot/tools") {
      const tools = await getTools();
      return send(res, 200, { tools });
    }
    if (req.method === "POST" && url.pathname === "/api/metabot/call") {
      const body = await readBody(req);
      if (typeof body.name !== "string" || !body.name.trim()) return send(res, 400, { error: "Falta el nombre de la herramienta." });
      if (body.arguments !== undefined && (typeof body.arguments !== "object" || body.arguments === null || Array.isArray(body.arguments))) {
        return send(res, 400, { error: "Los argumentos deben ser un objeto JSON." });
      }
      const result = await callTool(body.name, body.arguments || {});
      return send(res, 200, result);
    }
    return send(res, 404, { error: "Ruta no encontrada." });
  } catch (error) {
    console.error("MetaBot API:", error);
    const message = error?.name === "TimeoutError" ? "MetaBot tardó demasiado en responder." : (error?.message || "Error interno.");
    return send(res, 502, { error: message });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("RustLogix MetaBot API escuchando en el puerto " + PORT);
});
