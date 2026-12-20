(() => {
  const form = document.getElementById("rust-player-search-form");
  if (!form) return;

  const input = document.getElementById("rust-player-steamid");
  const submit = document.getElementById("rust-player-search-submit");
  const status = document.getElementById("rust-player-search-status");
  const results = document.getElementById("rust-player-search-results");
  const API = "https://rustlogix-metabot-api.onrender.com/api/players/search-server-recent";
  const SERVER_STORAGE_KEY = "rustlogix:lastRustServer:v1";

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  function getSelectedServer() {
    try {
      const saved = JSON.parse(localStorage.getItem(SERVER_STORAGE_KEY) || "null");
      if (!saved || !saved.name || !/^\d+$/.test(String(saved.id || ""))) return null;
      return { name: String(saved.name).trim(), id: String(saved.id).trim() };
    } catch (_) {
      return null;
    }
  }

  function formatDate(value) {
    if (!value) return "Fecha no disponible";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Fecha no disponible"
      : date.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
  }

  function render(data) {
    const server = data.server || {};
    const matches = Array.isArray(data.matches) ? data.matches : [];
    const avatar = data.steamAvatar
      ? '<img src="' + escapeHtml(data.steamAvatar) + '" alt="Avatar de Steam" loading="lazy" referrerpolicy="no-referrer">'
      : '<div class="rust-player-avatar-fallback">STEAM</div>';

    const cards = matches.map((match, index) => {
      const state = match.active
        ? '<div class="rust-player-online-banner is-online"><i class="rust-player-active-dot"></i><span><strong>CONECTADO AHORA</strong><small>Sesión activa en el servidor seleccionado</small></span></div>'
        : '<div class="rust-player-online-banner is-offline"><i class="rust-player-offline-dot"></i><span><strong>OFFLINE</strong><small>Sesión finalizada durante los últimos 60 minutos</small></span></div>';
      return '<article class="rust-player-result ' + (match.active ? 'is-online' : 'is-offline') + '">' +
        '<div class="rust-player-result-heading"><div><small>COINCIDENCIA #' + (index + 1) + '</small><h3>' + escapeHtml(match.playerName) + '</h3></div><span>NOMBRE IDÉNTICO</span></div>' +
        state +
        '<div class="rust-player-overview"><section><h5>SESIÓN EN ' + escapeHtml(server.name || "SERVIDOR SELECCIONADO") + '</h5>' +
        '<dl><div><dt>Inicio</dt><dd>' + escapeHtml(formatDate(match.start)) + '</dd></div>' +
        (match.end ? '<div><dt>Fin</dt><dd>' + escapeHtml(formatDate(match.end)) + '</dd></div>' : '') +
        (match.activityAt ? '<div><dt>Última actividad</dt><dd>' + escapeHtml(formatDate(match.activityAt)) + '</dd></div>' : '') +
        '</dl></section></div>' +
        '<a class="rust-player-profile-link" href="' + escapeHtml(match.profileUrl) + '" target="_blank" rel="noopener noreferrer">ABRIR PERFIL EN BATTLEMETRICS ↗</a>' +
        '</article>';
    }).join("");

    results.innerHTML =
      '<div class="rust-player-steam-profile">' + avatar +
      '<div><small>PERFIL DE STEAM · NOMBRE PÚBLICO</small><h3>' + escapeHtml(data.resolvedPlayerName || "Jugador") + '</h3>' +
      (data.steamId ? '<a href="https://steamcommunity.com/profiles/' + encodeURIComponent(data.steamId) + '/" target="_blank" rel="noopener noreferrer">VER PERFIL DE STEAM ↗</a>' : '') +
      '</div></div>' +
      '<div class="rust-player-matches-heading"><b>' + matches.length + '</b> PERFILES CON ACTIVIDAD EN EL SERVIDOR · ÚLTIMOS 60 MINUTOS</div>' +
      (cards || '<p class="rust-player-empty">No se encontraron perfiles con el nombre idéntico que tengan una sesión en este servidor durante los últimos 60 minutos.</p>') +
      '<p class="rust-player-disclaimer">Steam resuelve el nombre público. BattleMetrics busca perfiles con ese nombre idéntico y solo muestra aquellos con una sesión activa o registrada en los últimos 60 minutos en el servidor seleccionado. Un nombre compartido no confirma que sea la misma cuenta de Steam.</p>';
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const steamid = input.value.trim();
    if (!/^7656119\d{10}$/.test(steamid)) {
      status.textContent = "Introduce un SteamID64 válido de 17 dígitos.";
      results.innerHTML = "";
      input.focus();
      return;
    }

    const server = getSelectedServer();
    if (!server) {
      status.textContent = "Primero selecciona un servidor en el buscador de servidor. Esta búsqueda utiliza ese servidor guardado.";
      results.innerHTML = "";
      return;
    }

    submit.disabled = true;
    submit.textContent = "BUSCANDO…";
    status.textContent = "Obteniendo el nombre de Steam, buscando perfiles idénticos y comprobando sus sesiones en " + server.name + "…";
    results.innerHTML = "";

    try {
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steamid, serverId: server.id, serverName: server.name }),
        signal: AbortSignal.timeout(55000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo completar la búsqueda.");
      render(data);
      status.textContent = "Consulta completada. Servidor revisado: " + (data.server?.name || server.name) + ".";
    } catch (error) {
      status.textContent = error.message || "Error al buscar el jugador.";
    } finally {
      submit.disabled = false;
      submit.textContent = "BUSCAR JUGADOR ↗";
    }
  });
})();