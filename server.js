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
const PLAYER_SEARCH_CACHE_MS = 5 * 60_000;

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
      let steamAvatar = null;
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
        const steamPlayer = steamJson?.response?.players?.[0];
        resolvedPlayerName = steamPlayer?.personaname || "";
        steamAvatar = steamPlayer?.avatarfull || steamPlayer?.avatarmedium || steamPlayer?.avatar || null;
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

      // No consultar la base global de perfiles de BattleMetrics.
      // La búsqueda se limita al servidor seleccionado y a sus sesiones.

      // Consultar las sesiones DESDE el servidor seleccionado. Así el propio
      // endpoint garantiza que cada sesión pertenece a ese servidor.
      // Filtramos las sesiones del propio servidor por nombre exacto o SteamID64.
      const cutoff = Date.now() - 60 * 60_000;
      const sessions = [];
      let pagesRead = 0;
      let historyMayBePartial = false;
      const sessionsEndpoint =
        "https://api.battlemetrics.com/servers/" +
        encodeURIComponent(selectedServer.id) +
        "/relationships/sessions";
      // Este endpoint de BattleMetrics solo admite el intervalo start/stop.
      // No admite timestamp; las sesiones activas iniciadas antes del intervalo
      // no pueden obtenerse mediante esta relación de sesiones.
      const historyStop = new Date();
      const historyStart = new Date(cutoff);
      const recentSessionsUrl = new URL(sessionsEndpoint);
      recentSessionsUrl.searchParams.set("start", historyStart.toISOString());
      recentSessionsUrl.searchParams.set("stop", historyStop.toISOString());

      const readSessionPages = async (initialUrl, label) => {
        let next = initialUrl.toString();
        let read = 0;
        while (next && read < 10) {
          const parsed = new URL(next);
          if (parsed.origin !== "https://api.battlemetrics.com") {
            throw new Error("BattleMetrics devolvió una paginación no válida.");
          }
          const response = await fetch(parsed, {
            headers,
            signal: AbortSignal.timeout(9000)
          });
          if (!response.ok) {
            const detail = (await response.text()).slice(0, 700);
            console.error("[SERVER PLAYER SEARCH] " + label + " HTTP", response.status, detail);
            throw Object.assign(new Error(
              response.status === 403
                ? "BattleMetrics denegó las sesiones del servidor (403)."
                : "No se pudo consultar las sesiones del servidor (HTTP " + response.status + ")."
            ), { status: response.status, detail });
          }
          const page = await response.json();
          sessions.push(...(page.data || []));
          next = page.links?.next || null;
          read++;
          pagesRead++;
          if (!(page.data || []).length) break;
        }
        if (next) historyMayBePartial = true;
      };

      // La consulta del intervalo de los últimos 60 minutos es la base
      // obligatoria: si falla, devolvemos el error real de BattleMetrics.
      try {
        console.log("[SERVER PLAYER SEARCH] Recent session history URL", recentSessionsUrl.toString());
        await readSessionPages(recentSessionsUrl, "Recent session history");
      } catch (sessionError) {
        return send(res, sessionError.status === 403 ? 503 : 502, {
          error: sessionError.message || "No se pudieron consultar las sesiones del servidor.",
          detail: sessionError.detail || null
        });
      }



      // El snapshot y el intervalo pueden devolver la misma sesión.
      const uniqueSessions = new Map();
      for (const session of sessions) uniqueSessions.set(String(session.id), session);
      sessions.length = 0;
      sessions.push(...uniqueSessions.values());

      const matches = [];
      const seenSessions = new Set();
      for (const session of sessions) {
        const attrs = session.attributes || {};
        const playerId = session.relationships?.player?.data?.id || null;
        const sessionName = String(attrs.name || "").trim();
        // La coincidencia se decide con los datos de la sesión de ESTE servidor.
        // Si se proporcionó SteamID64, también se compara con el ID de jugador BM.
        const nameMatches = normalize(sessionName) === normalize(resolvedPlayerName);
        if (!nameMatches) continue;
        const start = attrs.start || attrs.firstTime || null;
        const stop = attrs.stop ?? null;
        const startMs = start ? Date.parse(start) : NaN;
        const stopMs = stop ? Date.parse(stop) : NaN;
        const lastActivityMs = attrs.lastTime ? Date.parse(attrs.lastTime) : NaN;
        // BattleMetrics marca una sesión activa cuando attributes.stop es null/vacío.
        // lastTime puede existir durante una sesión activa y no debe convertirla en offline.
        const active = (stop === null || stop === "") &&
          Number.isFinite(startMs) && startMs <= Date.now() + 5 * 60_000;
        const activityMs = active
          ? Date.now()
          : (Number.isFinite(stopMs) ? stopMs : Number.isFinite(lastActivityMs) ? lastActivityMs : Number.isFinite(startMs) ? startMs : NaN);
        if (!active && (!Number.isFinite(activityMs) || activityMs < cutoff ||
            activityMs > Date.now() + 5 * 60_000)) continue;
        const key = String(session.id);
        if (seenSessions.has(key)) continue;
        seenSessions.add(key);
        matches.push({
          sessionId: key,
          playerId: playerId ? String(playerId) : null,
          playerName: sessionName,
          profileUrl: playerId
            ? "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId)
            : null,
          start: Number.isFinite(startMs) ? new Date(startMs).toISOString() : null,
          end: Number.isFinite(stopMs) ? new Date(stopMs).toISOString() : null,
          active,
          activityAt: Number.isFinite(activityMs) ? new Date(activityMs).toISOString() : null
        });
      }
      // Snapshot de jugadores conectados ahora: BattleMetrics expone la lista
      // actual mediante GET /servers/{id}?include=player. Esto cubre sesiones
      // que comenzaron hace más de 60 minutos y no aparecen en el historial reciente.
      try {
        const livePlayersUrl = new URL(
          "https://api.battlemetrics.com/servers/" +
          encodeURIComponent(selectedServer.id)
        );
        livePlayersUrl.searchParams.set("include", "player");
        console.log("[SERVER PLAYER SEARCH] Live player list URL", livePlayersUrl.toString());
        const livePlayersResponse = await fetch(livePlayersUrl, {
          headers,
          signal: AbortSignal.timeout(9000)
        });
        if (!livePlayersResponse.ok) {
          const detail = (await livePlayersResponse.text()).slice(0, 500);
          console.warn("[SERVER PLAYER SEARCH] Live player list omitida HTTP", livePlayersResponse.status, detail);
        } else {
          const livePlayersJson = await livePlayersResponse.json();
          const livePlayers = (livePlayersJson?.included || [])
            .filter(item => item?.type === "player");
          console.log("[SERVER PLAYER SEARCH] Live player list count", livePlayers.length);
          const matchedPlayerIds = new Set(matches.filter(item => item.active && item.playerId).map(item => item.playerId));
          for (const player of livePlayers) {
            const livePlayerId = String(player?.id || "");
            const livePlayerName = String(player?.attributes?.name || "").trim();
            if (!livePlayerId) continue;
            const liveNameMatches = normalize(livePlayerName) === normalize(resolvedPlayerName);
            if (!liveNameMatches) continue;
            if (matchedPlayerIds.has(livePlayerId)) continue;
            matches.push({
              sessionId: "live-" + livePlayerId,
              playerId: livePlayerId,
              playerName: livePlayerName,
              profileUrl: "https://www.battlemetrics.com/players/" + encodeURIComponent(livePlayerId),
              start: null,
              end: null,
              active: true,
              activityAt: new Date().toISOString()
            });
            matchedPlayerIds.add(livePlayerId);
          }
        }
      } catch (livePlayersError) {
        console.warn("[SERVER PLAYER SEARCH] Live player list unavailable; keeping session history:", livePlayersError?.message || livePlayersError);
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
        searchType: isSteamId ? "steamid64_in_server_sessions" : "name_in_server_sessions",
        steamId: isSteamId ? playerQuery : null,
        steamAvatar,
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


  if (req.method === "POST" && url.pathname === "/api/players/search-server-recent") {
    console.log("[PLAYER SEARCH SERVER RECENT] Solicitud recibida");
    if (!rateLimit(req)) return send(res, 429, { error: "Demasiadas búsquedas. Espera un minuto e inténtalo de nuevo." });
    try {
      const body = await readBody(req);
      const steamId = String(body.steamid || "").trim();
      const serverId = String(body.serverId || "").trim();
      if (!/^7656119\d{10}$/.test(steamId)) return send(res, 400, { error: "Introduce un SteamID64 válido de 17 dígitos." });
      if (!/^\d+$/.test(serverId)) return send(res, 400, { error: "Primero selecciona un servidor en el buscador de servidor." });
      const steamKey = process.env.STEAM_API_KEY;
      const bmToken = process.env.BATTLEMETRICS_TOKEN;
      if (!steamKey || !bmToken) return send(res, 503, { error: "Faltan STEAM_API_KEY o BATTLEMETRICS_TOKEN en Render." });
      const headers = { Authorization: "Bearer " + bmToken, Accept: "application/json" };

      const [steamResponse, serverResponse] = await Promise.all([
        fetch("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=" + encodeURIComponent(steamKey) + "&steamids=" + encodeURIComponent(steamId), { signal: AbortSignal.timeout(7000) }),
        fetch("https://api.battlemetrics.com/servers/" + encodeURIComponent(serverId), { headers, signal: AbortSignal.timeout(9000) })
      ]);
      if (!steamResponse.ok) throw new Error("Steam respondió HTTP " + steamResponse.status + ".");
      if (!serverResponse.ok) {
        const detail = (await serverResponse.text()).slice(0, 400);
        return send(res, serverResponse.status === 403 ? 503 : 502, { error: "No se pudo verificar el servidor seleccionado en BattleMetrics (HTTP " + serverResponse.status + ").", detail });
      }
      const steamJson = await steamResponse.json();
      const steamPlayer = steamJson?.response?.players?.[0];
      if (!steamPlayer?.personaname) return send(res, 404, { error: "Steam no devolvió un nombre público para ese SteamID64." });
      const serverJson = await serverResponse.json();
      const serverAttributes = serverJson?.data?.attributes || {};
      const server = {
        id: serverId,
        name: serverAttributes.name || String(body.serverName || "Servidor seleccionado"),
        ip: serverAttributes.ip || serverAttributes.address || "",
        port: serverAttributes.port || null,
        players: serverAttributes.players ?? null,
        maxPlayers: serverAttributes.maxPlayers ?? null,
        url: "https://www.battlemetrics.com/servers/" + encodeURIComponent(serverId)
      };

      // Buscar perfiles globales por el nombre de Steam. La actividad se
      // comprueba después exclusivamente dentro del servidor seleccionado.
      const profileSearchUrl = new URL("https://api.battlemetrics.com/players");
      profileSearchUrl.searchParams.set("filter[search]", steamPlayer.personaname);
      profileSearchUrl.searchParams.set("page[size]", "100");
      console.log("[PLAYER SEARCH SERVER RECENT] Exact-name profile search", profileSearchUrl.toString());
      const profileResponse = await fetch(profileSearchUrl, { headers, signal: AbortSignal.timeout(10000) });
      if (profileResponse.status === 403) return send(res, 503, { error: "BattleMetrics rechazó la búsqueda global de jugadores (403). Comprueba los permisos del token." });
      if (!profileResponse.ok) {
        const detail = (await profileResponse.text()).slice(0, 500);
        throw new Error("BattleMetrics respondió HTTP " + profileResponse.status + " al buscar perfiles. " + detail);
      }
      const profileJson = await profileResponse.json();
      const normalizeExactName = value => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
      const exactProfiles = (profileJson?.data || []).filter(profile =>
        normalizeExactName(profile?.attributes?.name) === normalizeExactName(steamPlayer.personaname)
      ).slice(0, 10);
      console.log("[PLAYER SEARCH SERVER RECENT] Exact profiles", exactProfiles.length);

      const cutoff = Date.now() - 60 * 60_000;
      const matches = [];
      let sessionsChecked = 0;
      let partialProfiles = 0;
      const profileResults = await Promise.all(exactProfiles.map(async profile => {
        const profileId = String(profile?.id || "");
        if (!/^\d+$/.test(profileId)) return null;
        const sessions = [];
        let next = new URL("https://api.battlemetrics.com/players/" + encodeURIComponent(profileId) + "/relationships/sessions");
        next.searchParams.set("include", "server");
        next.searchParams.set("page[size]", "100");
        let pages = 0;
        try {
          while (next && pages < 5) {
            const response = await fetch(next, { headers, signal: AbortSignal.timeout(12000) });
            if (!response.ok) {
              const detail = (await response.text()).slice(0, 350);
              console.warn("[PLAYER SEARCH SERVER RECENT] Sessions HTTP", response.status, profileId, detail);
              return null;
            }
            const json = await response.json();
            sessions.push(...(json?.data || []));
            const nextLink = json?.links?.next || null;
            next = nextLink ? new URL(nextLink) : null;
            pages++;
            if (!(json?.data || []).length) break;
          }
          if (next) partialProfiles++;
          sessionsChecked += sessions.length;
          const candidates = sessions.filter(session =>
            String(session?.relationships?.server?.data?.id || "") === serverId
          ).map(session => {
            const attrs = session?.attributes || {};
            const start = attrs.start || attrs.firstTime || null;
            const stop = attrs.stop ?? null;
            const lastTime = attrs.lastTime || null;
            const startMs = start ? Date.parse(start) : NaN;
            const stopMs = stop ? Date.parse(stop) : NaN;
            const lastMs = lastTime ? Date.parse(lastTime) : NaN;
            const active = (stop === null || stop === "") && Number.isFinite(startMs);
            const activityMs = active ? Date.now() : (Number.isFinite(stopMs) ? stopMs : Number.isFinite(lastMs) ? lastMs : startMs);
            if (!active && (!Number.isFinite(activityMs) || activityMs < cutoff || activityMs > Date.now() + 5 * 60_000)) return null;
            return {
              sessionId: String(session.id),
              playerId: profileId,
              playerName: String(profile?.attributes?.name || steamPlayer.personaname),
              profileUrl: "https://www.battlemetrics.com/players/" + encodeURIComponent(profileId),
              start,
              end: stop || null,
              active,
              activityAt: Number.isFinite(activityMs) ? new Date(activityMs).toISOString() : null
            };
          }).filter(Boolean);
          if (!candidates.length) return null;
          candidates.sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.activityAt || 0) - Date.parse(a.activityAt || 0));
          return candidates[0];
        } catch (error) {
          console.warn("[PLAYER SEARCH SERVER RECENT] Sessions failed", profileId, error?.message || error);
          return null;
        }
      }));
      for (const result of profileResults) if (result) matches.push(result);
      matches.sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.activityAt || 0) - Date.parse(a.activityAt || 0));
      return send(res, 200, {
        server,
        steamId,
        steamAvatar: steamPlayer.avatarfull || steamPlayer.avatarmedium || steamPlayer.avatar || "",
        resolvedPlayerName: steamPlayer.personaname,
        searchType: "steamid64_via_steam_name_exact_profiles_server_sessions",
        windowMinutes: 60,
        profilesFound: exactProfiles.length,
        profilesChecked: exactProfiles.length,
        sessionsChecked,
        historyMayBePartial: partialProfiles > 0,
        matches
      });
    } catch (error) {
      console.error("[PLAYER SEARCH SERVER RECENT]", error);
      return send(res, 502, { error: error?.name === "TimeoutError" ? "La consulta de Steam o BattleMetrics tardó demasiado. Inténtalo de nuevo." : (error.message || "No se pudo completar la búsqueda de actividad reciente.") });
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

      // First Seen se obtiene de los metadatos JSON de BattleMetrics.
      // No descargamos la página pública: desde Render responde HTTP 403.
      let publicFirstSeen = null;

      // BattleMetrics Overview: consulta directamente las estadísticas del perfil,
      // igual que la vista de estadísticas del jugador, sin sumar servidores.
      let totalRustPlaytime = null;
      let totalRustPlaytimeSource = null;
      let weekRustPlaytime = null;
      const statisticsStop = new Date();
      const statisticsHeaders = {
        ...headers,
        "Accept": "application/json",
        "Referer": "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId)
      };
      async function fetchRustTimePlayed(startDate, label) {
        const statisticsUrl = new URL(
          "https://www.battlemetrics.com/_api/players/" +
          encodeURIComponent(playerId) + "/time-played-statistics"
        );
        statisticsUrl.searchParams.set("start", startDate.toISOString());
        statisticsUrl.searchParams.set("stop", statisticsStop.toISOString());
        const statisticsResponse = await fetch(statisticsUrl, {
          headers: statisticsHeaders,
          signal: AbortSignal.timeout(12000)
        });
        if (!statisticsResponse.ok) {
          const detail = (await statisticsResponse.text().catch(() => "")).slice(0, 500);
          console.warn("[PLAYER SERVERS] BattleMetrics Overview " + label + " HTTP " +
            statisticsResponse.status + ":", playerId, detail);
          return null;
        }
        const statisticsJson = await statisticsResponse.json();
        const statisticsRows = Array.isArray(statisticsJson?.data) ? statisticsJson.data : [];
        console.log("[PLAYER SERVERS] Overview statistics response:", playerId, label, {
          status: statisticsResponse.status,
          topLevelKeys: Object.keys(statisticsJson || {}),
          dataCount: statisticsRows.length,
          resources: statisticsRows.slice(0, 12).map(item => ({
            type: item?.type || null,
            id: item?.id || null,
            attributeKeys: Object.keys(item?.attributes || {}),
            timePlayed: item?.attributes?.timePlayed ?? null
          }))
        });
        const resource = statisticsRows.find(item =>
          item?.type === "playerTimePlayedStatistics" &&
          String(item?.id) === playerId + ":rust"
        );
        const seconds = Number(resource?.attributes?.timePlayed);
        return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
      }
      try {
        const lifetimeSeconds = await fetchRustTimePlayed(
          new Date("2013-12-11T00:00:00.000Z"),
          "lifetime"
        );
        if (lifetimeSeconds !== null) {
          totalRustPlaytime = Math.round(lifetimeSeconds / 60);
          totalRustPlaytimeSource = "overview";
        }
      } catch (error) {
        console.warn("[PLAYER SERVERS] Lifetime Rust playtime unavailable:", playerId, error?.message || error);
      }
      try {
        const weekStart = new Date(statisticsStop.getTime() - 7 * 24 * 60 * 60 * 1000);
        const weekSeconds = await fetchRustTimePlayed(weekStart, "weekly");
        if (weekSeconds !== null) weekRustPlaytime = Math.round(weekSeconds / 3600 * 10) / 10;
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

      // BattleMetrics puede exponer First Seen en los metadatos del jugador
      // o en la relación de cada servidor. Si solo hay fechas por servidor,
      // usamos la más antigua entre los servidores Rust recibidos.
      const validFirstSeen = value =>
        typeof value === "string" && Number.isFinite(Date.parse(value));
      const directFirstSeenCandidates = [
        profileJson?.data?.meta?.firstSeen,
        profileJson?.data?.attributes?.firstSeen,
        aggregateJson?.data?.meta?.firstSeen,
        aggregateJson?.data?.attributes?.firstSeen
      ].filter(validFirstSeen);
      const serverFirstSeenCandidates = included
        .filter(item => item?.type === "server")
        .map(item => item?.meta?.firstSeen || item?.attributes?.firstSeen)
        .filter(validFirstSeen);
      const firstSeenCandidates = [...directFirstSeenCandidates, ...serverFirstSeenCandidates];
      if (firstSeenCandidates.length) {
        publicFirstSeen = new Date(
          Math.min(...firstSeenCandidates.map(value => Date.parse(value)))
        ).toISOString();
      }
      console.log("[PLAYER SERVERS] First Seen metadata diagnostic:", playerId, {
        profileMetaFirstSeen: profileJson?.data?.meta?.firstSeen || null,
        profileAttributeFirstSeen: profileJson?.data?.attributes?.firstSeen || null,
        aggregateMetaFirstSeen: aggregateJson?.data?.meta?.firstSeen || null,
        serverCount: included.filter(item => item?.type === "server").length,
        serverFirstSeenCount: serverFirstSeenCandidates.length,
        aggregatePagesComplete: !aggregateHasMorePages,
        officialDate: publicFirstSeen
      });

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
        .filter(([, server]) => server.meta?.timePlayed !== undefined && server.meta?.timePlayed !== null)
        .map(([, server]) => Number(server.meta.timePlayed))
        .filter(seconds => Number.isFinite(seconds) && seconds >= 0);
      const relationshipCoverageComplete = relationshipServerIds.size > 0 &&
        !relationshipHasMorePages &&
        [...relationshipServerIds].every(serverId => bmServersForPlaytime.has(serverId));
      const allRustTimesAvailable = rustServers.length > 0 &&
        validRustTimes.length === rustServers.length &&
        relationshipCoverageComplete;
      // La respuesta agregada puede incluir todos los servidores aunque la
      // relación /relationships/servers no esté disponible (por ejemplo, HTTP 405).
      // Si la paginación agregada terminó y todos los servidores Rust incluidos
      // tienen meta.timePlayed, podemos calcular el total con cobertura completa.
      const aggregateRustTimesComplete = !aggregateHasMorePages &&
        rustServers.length > 0 &&
        validRustTimes.length === rustServers.length;
      const rustSeconds = validRustTimes.reduce((sum, seconds) => sum + seconds, 0);
      if (totalRustPlaytime === null && aggregateRustTimesComplete) {
        totalRustPlaytime = Math.round(rustSeconds / 60);
        totalRustPlaytimeSource = "battlemetrics_aggregate";
      } else if (totalRustPlaytime === null && allRustTimesAvailable) {
        totalRustPlaytime = Math.round(rustSeconds / 60);
        totalRustPlaytimeSource = "server_relationships_fallback";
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
      // BattleMetrics Overview muestra First Seen / Last Seen en los metadatos
      // del perfil. Esos valores tienen prioridad sobre las sesiones paginadas.
      const officialFirstSeen = publicFirstSeen ||
        profileJson?.data?.meta?.firstSeen || profileAttributes.firstSeen || null;
      const officialLastSeen = profileJson?.data?.meta?.lastSeen ||
        profileAttributes.lastSeen || null;
      const profile = {
        firstSeen: officialFirstSeen,
        firstSeenSource: officialFirstSeen ? "battlemetrics_overview" : "session_history",
        firstSeenPartial: !officialFirstSeen && Boolean(nextPage),
        lastSeen: officialLastSeen || profileAttributes.updatedAt || null,
        private: Boolean(profileAttributes.private),
        positiveMatch: profileAttributes.positiveMatch ?? null,
        flags: profileFlags,
        notes: profileNotes
      };

      // Solo reconstruir First Seen desde sesiones si BattleMetrics no entrega
      // el dato oficial del perfil. En ese caso se marca como aproximado/parcial.
      const observedStarts = allSessions
        .map(session => session?.attributes?.start || session?.attributes?.firstTime)
        .filter(value => value && Number.isFinite(Date.parse(value)))
        .map(value => Date.parse(value));
      if (!profile.firstSeen && observedStarts.length) {
        profile.firstSeen = new Date(Math.min(...observedStarts)).toISOString();
        profile.firstSeenPartial = true;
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

      const rustPlaytimeStatus = totalRustPlaytimeSource === "overview"
        ? "available"
        : (totalRustPlaytime !== null
          ? "estimated"
          : (aggregateJson?.data && rustServerIds.length === 0 ? "no_rust_servers" : "unavailable"));

      if (!allSessions.length) return send(res, 200, {
        profile, servers: [], totalPlaytimeHours: null, totalRustPlaytime,
        totalRustPlaytimeSource, rustServerCount: rustServerIds.length, rustPlaytimeStatus, weekRustPlaytime,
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
        totalRustPlaytimeSource, rustServerCount: rustServerIds.length, rustPlaytimeStatus, weekRustPlaytime,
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
