(() => {
  const form = document.getElementById("rust-server-player-form");
  if (!form) return;
  const serverInput = document.getElementById("rust-server-player-server");
  const playerInput = document.getElementById("rust-server-player-player");
  const submit = document.getElementById("rust-server-player-submit");
  const status = document.getElementById("rust-server-player-status");
  const results = document.getElementById("rust-server-player-results");
  const API = "https://rustlogix-metabot-api.onrender.com/api/servers/player-search";
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const date = value => {
    if (!value) return "Fecha no disponible";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "Fecha no disponible" :
      parsed.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
  };
  function renderServerChoices(servers) {
    results.innerHTML = '<div class="rust-server-player-result"><p class="rust-server-player-empty">Se encontraron varios servidores. Especifica mejor el nombre o utiliza la IP:</p>' +
      servers.map(server => '<div class="rust-server-player-candidate"><span><strong>' + escapeHtml(server.name) +
        '</strong><br><small>' + escapeHtml(server.ip || "IP no disponible") + (server.port ? ":" + escapeHtml(server.port) : "") +
        '</small></span><a href="' + escapeHtml(server.url) + '" target="_blank" rel="noopener noreferrer">VER EN BATTLEMETRICS ↗</a></div>').join("") + '</div>';
  }
  function render(data) {
    const server = data.server;
    const header = '<div class="rust-server-player-server"><div><strong>' + escapeHtml(server.name) +
      '</strong><br><small>' + escapeHtml(server.ip || "IP no disponible") + (server.port ? ":" + escapeHtml(server.port) : "") +
      ' · ' + escapeHtml(server.players ?? "—") + (server.maxPlayers ? "/" + escapeHtml(server.maxPlayers) : "") +
      ' jugadores</small></div><a href="' + escapeHtml(server.url) + '" target="_blank" rel="noopener noreferrer">BATTLEMETRICS ↗</a></div>';
    if (!data.matches?.length) {
      const searchedPlayer = data.searchType === "steamid64_via_steam_name"
        ? (data.resolvedPlayerName || "nombre de Steam no disponible")
        : (data.resolvedPlayerName || data.playerQuery || "jugador");
      const searchNote = data.searchType === "steamid64_via_steam_name"
        ? '<p class="rust-server-player-meta">SteamID64 consultado: ' + escapeHtml(data.playerQuery) +
          '<br>Nombre público obtenido de Steam: <strong>' + escapeHtml(searchedPlayer) + '</strong></p>'
        : '';
      const partialNote = data.historyMayBePartial
        ? ' · El historial está incompleto: no se puede confirmar una ausencia.'
        : '';
      results.innerHTML = '<div class="rust-server-player-result">' + header +
        '<p class="rust-server-player-empty">No se encontró a <strong>' + escapeHtml(searchedPlayer) +
        '</strong> conectado ni en las sesiones registradas durante los últimos 60 minutos en este servidor.</p>' +
        searchNote +
        '<p class="rust-server-player-meta">Sesiones revisadas: ' + escapeHtml(data.sessionsChecked) +
        partialNote + '</p></div>';
      return;
    }
    results.innerHTML = '<div class="rust-server-player-result">' + header +
      data.matches.map(match => {
        const state = match.active
          ? '<div class="rust-server-player-state is-online"><i class="rust-player-active-dot"></i> CONECTADO AHORA</div>'
          : '<div class="rust-server-player-state is-recent">ACTIVIDAD EN LOS ÚLTIMOS 60 MINUTOS</div>';
        return '<section style="padding-top:12px;border-top:1px solid #ffffff18">' + state +
          '<strong>' + escapeHtml(match.playerName) + '</strong><p class="rust-server-player-meta">Inicio: ' +
          escapeHtml(date(match.start)) + '<br>Fin: ' + escapeHtml(match.end ? date(match.end) : "Sesión sin hora de cierre") +
          '</p><a href="' + escapeHtml(match.profileUrl) + '" target="_blank" rel="noopener noreferrer">ABRIR PERFIL DEL JUGADOR ↗</a></section>';
      }).join("") +
      '<p class="rust-server-player-meta">Sesiones revisadas: ' + escapeHtml(data.sessionsChecked) +
      (data.historyMayBePartial ? ' · Historial parcial: se alcanzó el límite de páginas consultadas.' : '') + '</p></div>';
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const server = serverInput.value.trim();
    const player = playerInput.value.trim();
    if (!server || !player) return;
    submit.disabled = true;
    submit.textContent = "CONSULTANDO…";
    status.textContent = "Localizando el servidor y revisando sus sesiones…";
    results.innerHTML = "";
    try {
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ server, player }),
        signal: AbortSignal.timeout(35000)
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