(() => {
  const form = document.getElementById("rust-server-player-form");
  if (!form) return;
  const serverInput = document.getElementById("rust-server-player-server");
  const serverIdInput = document.getElementById("rust-server-player-server-id");
  const suggestions = document.getElementById("rust-server-player-suggestions");
  const playerInput = document.getElementById("rust-server-player-player");
  const submit = document.getElementById("rust-server-player-submit");
  const status = document.getElementById("rust-server-player-status");
  const results = document.getElementById("rust-server-player-results");
  const API = "https://rustlogix-metabot-api.onrender.com";
  let debounceTimer = null;
  let activeRequest = 0;
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const date = value => {
    if (!value) return "Fecha no disponible";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "Fecha no disponible" :
      parsed.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
  };
  function hideSuggestions() {
    suggestions.hidden = true;
    suggestions.innerHTML = "";
  }
  function showSuggestions(servers) {
    if (!servers.length) {
      hideSuggestions();
      return;
    }
    suggestions.innerHTML = servers.map(server =>
      '<button type="button" class="rust-server-player-suggestion" role="option" data-server-id="' + escapeHtml(server.id) +
      '" data-server-name="' + escapeHtml(server.name) + '"><span><strong>' + escapeHtml(server.name) +
      '</strong><small>' + escapeHtml(server.ip || "IP no disponible") +
      (server.port ? ":" + escapeHtml(server.port) : "") + '</small></span><span class="rust-server-player-suggestion-count">' +
      (server.players == null ? "" : escapeHtml(server.players + (server.maxPlayers ? "/" + server.maxPlayers : "") + " jugadores")) +
      '</span></button>'
    ).join("");
    suggestions.hidden = false;
  }
  serverInput.addEventListener("input", () => {
    serverIdInput.value = "";
    const query = serverInput.value.trim();
    clearTimeout(debounceTimer);
    if (query.length < 2) {
      hideSuggestions();
      return;
    }
    debounceTimer = setTimeout(async () => {
      const requestId = ++activeRequest;
      try {
        const response = await fetch(API + "/api/servers/suggest?q=" + encodeURIComponent(query), {
          signal: AbortSignal.timeout(10000)
        });
        const data = await response.json();
        if (requestId !== activeRequest || serverInput.value.trim() !== query) return;
        if (!response.ok) throw new Error(data.error || "No se pudieron cargar sugerencias.");
        showSuggestions(data.servers || []);
      } catch (error) {
        if (requestId === activeRequest) {
          hideSuggestions();
          status.textContent = error.message || "No se pudieron cargar sugerencias de servidores.";
        }
      }
    }, 300);
  });
  suggestions.addEventListener("click", event => {
    const choice = event.target.closest("[data-server-id]");
    if (!choice) return;
    serverInput.value = choice.dataset.serverName;
    serverIdInput.value = choice.dataset.serverId;
    hideSuggestions();
    status.textContent = "Servidor seleccionado: " + choice.dataset.serverName + ".";
  });
  document.addEventListener("click", event => {
    if (!event.target.closest("#rust-server-player-server") && !event.target.closest("#rust-server-player-suggestions")) hideSuggestions();
  });
  function renderServerChoices(servers) {
    results.innerHTML = '<div class="rust-server-player-result"><p class="rust-server-player-empty">Se encontraron varios servidores. Especifica mejor el nombre o utiliza la IP:</p>' +
      servers.map(server => '<div class="rust-server-player-candidate"><span><strong>' + escapeHtml(server.name) +
        '</strong><br><small>' + escapeHtml(server.ip || "IP no disponible") + (server.port ? ":" + escapeHtml(server.port) : "") +
        '</small></span><a href="' + escapeHtml(server.url) + '" target="_blank" rel="noopener noreferrer">VER EN BATTLEMETRICS ↗</a></div>').join("") + '</div>';
  }
  const formatStat = (value, suffix = "") => value === null || value === undefined || !Number.isFinite(Number(value))
    ? "No disponible" : Number(value).toLocaleString("es-CL", { maximumFractionDigits: 1 }) + suffix;

  let extensionAvailabilityPromise = null;
  function hasRustLogixExtension() {
    if (extensionAvailabilityPromise) return extensionAvailabilityPromise;
    extensionAvailabilityPromise = new Promise(resolve => {
      const requestId = "rl-server-ping-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      const onMessage = event => {
        if (event.source !== window || event.origin !== location.origin) return;
        const message = event.data;
        if (message?.source === "RUSTLOGIX_EXTENSION" &&
            message.type === "EXTENSION_READY" &&
            message.requestId === requestId) {
          window.removeEventListener("message", onMessage);
          clearTimeout(timer);
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        resolve(false);
      }, 1200);
      window.addEventListener("message", onMessage);
      window.postMessage({ source: "RUSTLOGIX_WEB", type: "PING_EXTENSION", requestId }, location.origin);
    });
    return extensionAvailabilityPromise;
  }
  async function lookupOverviewWithExtension(playerId) {
    const available = await hasRustLogixExtension();
    if (!available) return { ok: false, error: "Extensión RustLogix no detectada." };
    const requestId = "rl-server-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    const profileUrl = "https://www.battlemetrics.com/players/" + encodeURIComponent(playerId);
    return new Promise(resolve => {
      let settled = false;
      const finish = result => {
        if (settled) return;
        settled = true;
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        resolve(result);
      };
      const onMessage = event => {
        if (event.source !== window || event.origin !== location.origin) return;
        const message = event.data;
        if (message?.source === "RUSTLOGIX_EXTENSION" &&
            message.type === "BATTLEMETRICS_RESULT" &&
            message.requestId === requestId) finish(message.result || { ok: false });
      };
      const timer = setTimeout(() => finish({ ok: false, error: "BattleMetrics no respondió con el Overview." }), 32000);
      window.addEventListener("message", onMessage);
      window.postMessage({
        source: "RUSTLOGIX_WEB",
        type: "LOOKUP_BATTLEMETRICS",
        requestId,
        profileUrl
      }, location.origin);
    });
  }
  const formatDuration = seconds => {
    const totalMinutes = Math.floor(Number(seconds) / 60);
    return Math.floor(totalMinutes / 60).toLocaleString("es-CL") + ":" +
      String(totalMinutes % 60).padStart(2, "0");
  };
  async function loadGlobalStats(match, data, target) {
    const endpoint = API + "/api/players/" + encodeURIComponent(match.playerId) + "/servers";
    const [profileResult, overviewResult] = await Promise.allSettled([
      fetch(endpoint, { signal: AbortSignal.timeout(45000) }).then(async response => {
        if (!response.ok) throw new Error("No se pudieron consultar las estadísticas de BattleMetrics.");
        return response.json();
      }),
      lookupOverviewWithExtension(match.playerId)
    ]);
    const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
    const overview = overviewResult.status === "fulfilled" ? overviewResult.value : null;
    const bmHours = overview?.ok && Number.isFinite(Number(overview.totalSeconds))
      ? Number(overview.totalSeconds) / 3600 : null;
    const steamHours = data.steamRustHours ?? null;
    const difference = bmHours !== null && steamHours !== null
      ? Math.round((steamHours - bmHours) * 10) / 10 : null;
    const firstSeen = profile?.profile?.firstSeen || null;
    const firstSeenPartial = Boolean(profile?.profile?.firstSeenPartial);
    target.innerHTML = '<div class="rust-player-stats"><div class="rust-player-stats-heading"><span>ESTADÍSTICAS GENERALES DEL JUGADOR</span><small>DATOS GLOBALES · RUST</small></div><div class="rust-player-stats-grid">' +
      '<div class="rust-player-stat"><small>SERVIDORES REGISTRADOS</small><strong>' + formatStat(profile?.rustServerCount) + '</strong></div>' +
      '<div class="rust-player-stat"><small>HORAS TOTALES BATTLEMETRICS</small><strong>' + (bmHours !== null ? escapeHtml(formatDuration(overview.totalSeconds)) + " h" : "No disponible") + '</strong></div>' +
      '<div class="rust-player-stat"><small>HORAS TOTALES RUST · STEAM</small><strong>' + formatStat(steamHours, " h") + '</strong></div>' +
      '<div class="rust-player-stat"><small>DIFERENCIA STEAM / BM</small><strong>' + formatStat(difference, " h") + '</strong></div>' +
      '<div class="rust-player-stat"><small>HORAS REGISTRADAS · ÚLTIMOS 7 DÍAS</small><strong>' + formatStat(profile?.weekRustPlaytime, " h") + '</strong></div>' +
      '<div class="rust-player-stat"><small>' + (firstSeenPartial ? "SESIÓN MÁS ANTIGUA RECUPERADA · HISTORIAL PARCIAL" : "SESIÓN MÁS ANTIGUA EN HISTORIAL BM") + '</small><strong>' + (firstSeen ? escapeHtml(date(firstSeen)) : "No disponible") + '</strong></div>' +
      '</div><p class="rust-player-stats-note">BattleMetrics: ' + (bmHours !== null ? "total leído del Overview del perfil." : escapeHtml(overview?.error || "total del Overview no disponible; activa la extensión RustLogix en Chrome.")) + ' Steam requiere SteamID64 y que el perfil permita consultar sus juegos. La fecha es la sesión más antigua recuperada; si el historial es parcial, puede haber sesiones anteriores no consultadas.</p></div>';
  }
  function render(data) {
    const server = data.server;
    const header = '<div class="rust-server-player-server"><div><strong>' + escapeHtml(server.name) +
      '</strong><br><small>' + escapeHtml(server.ip || "IP no disponible") + (server.port ? ":" + escapeHtml(server.port) : "") +
      ' · ' + escapeHtml(server.players ?? "—") + (server.maxPlayers ? "/" + escapeHtml(server.maxPlayers) : "") +
      ' jugadores</small></div><a href="' + escapeHtml(server.url) + '" target="_blank" rel="noopener noreferrer">BATTLEMETRICS ↗</a></div>';
    if (!data.matches?.length) {
      const searchedPlayer = data.resolvedPlayerName || data.playerQuery || "jugador";
      const searchNote = data.searchType === "steamid64_via_steam_name"
        ? '<p class="rust-server-player-meta">SteamID64 consultado: ' + escapeHtml(data.playerQuery) +
          '<br>Nombre público obtenido de Steam: <strong>' + escapeHtml(searchedPlayer) + '</strong></p>' : "";
      results.innerHTML = '<div class="rust-server-player-result">' + header +
        '<p class="rust-server-player-empty">No se encontró a <strong>' + escapeHtml(searchedPlayer) +
        '</strong> conectado ni en las sesiones registradas durante los últimos 60 minutos en este servidor.</p>' +
        searchNote + '<p class="rust-server-player-meta">Sesiones revisadas: ' + escapeHtml(data.sessionsChecked) +
        (data.historyMayBePartial ? " · Historial parcial: no se puede confirmar una ausencia." : "") + '</p></div>';
      return;
    }
    results.innerHTML = '<div class="rust-server-player-result">' + header +
      data.matches.map((match, index) => {
        const state = match.active
          ? '<div class="rust-server-player-state is-online"><i class="rust-player-active-dot"></i> CONECTADO AHORA</div>'
          : '<div class="rust-server-player-state is-recent">ACTIVIDAD EN LOS ÚLTIMOS 60 MINUTOS</div>';
        return '<section class="rust-server-player-match">' + state + '<strong>' + escapeHtml(match.playerName) +
          '</strong><p class="rust-server-player-meta">Inicio: ' + escapeHtml(date(match.start)) +
          (match.end ? '<br>Fin: ' + escapeHtml(date(match.end)) : '') +
          '</p><a href="' + escapeHtml(match.profileUrl) + '" target="_blank" rel="noopener noreferrer">ABRIR PERFIL DEL JUGADOR ↗</a>' +
          '<div id="rust-player-stats-' + index + '"><p class="rust-server-player-meta">Cargando estadísticas globales…</p></div></section>';
      }).join("") + '<p class="rust-server-player-meta">Sesiones revisadas: ' + escapeHtml(data.sessionsChecked) +
      (data.historyMayBePartial ? " · Historial parcial: se alcanzó el límite de páginas consultadas." : "") + '</p></div>';
    data.matches.forEach((match, index) => {
      const target = document.getElementById("rust-player-stats-" + index);
      if (target) loadGlobalStats(match, data, target).catch(error => {
        target.innerHTML = '<p class="rust-server-player-meta">' + escapeHtml(error.message || "No se pudieron cargar las estadísticas.") + '</p>';
      });
    });
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const server = serverInput.value.trim();
    const player = playerInput.value.trim();
    if (!server || !player) return;
    hideSuggestions();
    submit.disabled = true;
    submit.textContent = "CONSULTANDO…";
    status.textContent = "Localizando el servidor y revisando sus sesiones…";
    results.innerHTML = "";
    try {
      const response = await fetch(API + "/api/servers/player-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ server, serverId: serverIdInput.value || null, player }),
        signal: AbortSignal.timeout(55000)
      });
      const data = await response.json();
      if (response.status === 409 && Array.isArray(data.servers)) {
        renderServerChoices(data.servers);
        status.textContent = data.error || "Especifica mejor el servidor.";
      } else if (!response.ok) {
        throw new Error(data.error || "No se pudo completar la búsqueda.");
      } else {
        render(data);
        status.textContent = "Consulta completada. Servidor revisado: " + data.server.name + ".";
      }
    } catch (error) {
      status.textContent = error.message || "Error al consultar el servidor.";
    } finally {
      submit.disabled = false;
      submit.textContent = "BUSCAR EN ESTE SERVIDOR ↗";
    }
  });
})();