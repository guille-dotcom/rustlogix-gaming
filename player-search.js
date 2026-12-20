(() => {
  const form = document.getElementById("rust-player-search-form");
  if (!form) return;
  const input = document.getElementById("rust-player-steamid");
  const submit = document.getElementById("rust-player-search-submit");
  const status = document.getElementById("rust-player-search-status");
  const results = document.getElementById("rust-player-search-results");
  const API = "https://rustlogix-metabot-api.onrender.com/api/players/search";

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  function render(data) {
    const steam = data.steam;
    const cards = (data.matches || []).map((player, index) => {
      const servers = player.servers === null
        ? '<li class="rust-player-no-server">Consultando servidores…</li>'
        : (player.servers || []).length
          ? player.servers.map((server, i) => `<li><span>${i + 1}</span><a href="${escapeHtml(server.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(server.name)}</a></li>`).join("")
          : '<li class="rust-player-no-server">No hay sesiones recientes disponibles para mostrar.</li>';
      return `
        <article class="rust-player-result">
          <div class="rust-player-result-heading"><div><small>COINCIDENCIA #${index + 1}</small><h3>${escapeHtml(player.name)}</h3></div><span> NOMBRE IDÉNTICO </span></div>
          <div class="rust-player-playtime" aria-label="Horas jugadas">
            <div><small>HORAS BATTLEMETRICS</small><strong class="rust-player-bm-hours">Calculando…</strong><em class="rust-player-bm-note">Según sesiones registradas</em></div>
            <div><small>HORAS STEAM · RUST</small><strong>${steam.rustHours === null || steam.rustHours === undefined ? "No disponible" : escapeHtml(steam.rustHours.toLocaleString("es-CL") + " h")}</strong><em>${steam.rustHours === null || steam.rustHours === undefined ? "Detalles de juego privados o no disponibles" : "Tiempo registrado por Steam"}</em></div>
          </div>
          <div class="rust-player-server-heading">ÚLTIMOS 3 SERVIDORES REGISTRADOS</div>
          <ol>${servers}</ol>
          <a class="rust-player-profile-link" href="${escapeHtml(player.profileUrl)}" target="_blank" rel="noopener noreferrer">ABRIR PERFIL EN BATTLEMETRICS ↗</a>
        </article>`;
    }).join("");
    results.innerHTML = `
      <div class="rust-player-steam-profile">
        ${steam.avatar ? `<img src="${escapeHtml(steam.avatar)}" alt="">` : '<div class="rust-player-avatar-fallback">STEAM</div>'}
        <div><small>PERFIL DE STEAM</small><h3>${escapeHtml(steam.name)}</h3><a href="${escapeHtml(steam.profileUrl)}" target="_blank" rel="noopener noreferrer">VER PERFIL ↗</a></div>
      </div>
      <div class="rust-player-matches-heading"><b>${data.matches.length}</b> COINCIDENCIAS EXACTAS EN BATTLEMETRICS</div>
      ${cards || '<p class="rust-player-empty">No se encontraron perfiles con ese nombre exacto en BattleMetrics.</p>'}
      <p class="rust-player-disclaimer">La coincidencia se basa en el nombre público actual de Steam. No demuestra por sí sola que el perfil de BattleMetrics pertenezca a esa cuenta de Steam.</p>`;
    (data.matches || []).forEach(player => loadServers(player));
  }

  async function loadServers(player) {
    const card = [...results.querySelectorAll(".rust-player-result")].find(el => el.querySelector(".rust-player-profile-link")?.href === player.profileUrl);
    if (!card) return;
    const list = card.querySelector("ol");
    try {
      const response = await fetch(API.replace("/search", "/" + encodeURIComponent(player.id) + "/servers"), { signal: AbortSignal.timeout(12000) });
      const data = await response.json();
      if (!response.ok) {
        const diagnostics = (data.attempts || []).map(item =>
          item.endpoint + ": HTTP " + item.status + (item.detail ? " (" + item.detail + ")" : "")
        ).join(" | ");
        throw new Error([data.error, diagnostics].filter(Boolean).join(" — ") || "No se pudieron cargar los servidores.");
      }
      const hours = card.querySelector(".rust-player-bm-hours");
      const note = card.querySelector(".rust-player-bm-note");
      if (hours) hours.textContent = data.totalPlaytimeHours === undefined ? "No disponible" : Number(data.totalPlaytimeHours).toLocaleString("es-CL", { maximumFractionDigits: 1 }) + " h";
      if (note && data.sessionCount !== undefined) note.textContent = data.playtimePartial
        ? "Cálculo parcial · " + data.sessionCount + " sesiones"
        : "Basado en " + data.sessionCount + " sesiones registradas";
      list.innerHTML = (data.servers || []).length
        ? data.servers.map((server, i) => {
          const lastSeen = server.active
            ? "Activo ahora (sesión sin hora de cierre)"
            : server.lastSeen
              ? "Última vez visto: " + new Date(server.lastSeen).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
              : "Última actividad: fecha no disponible";
          const activeIndicator = server.active ? '<i class="rust-player-active-dot" aria-label="Sesión activa"></i>' : "";
          return `<li><span>${i + 1}</span><div class="rust-player-server-info"><a href="${escapeHtml(server.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(server.name)}</a><small class="${server.active ? "is-active" : ""}">${activeIndicator}${escapeHtml(lastSeen)}</small></div></li>`;
        }).join("")
        : '<li class="rust-player-no-server">No hay sesiones recientes disponibles.</li>';
    } catch (error) {
      const hours = card.querySelector(".rust-player-bm-hours");
      const note = card.querySelector(".rust-player-bm-note");
      if (hours) hours.textContent = "No disponible";
      if (note) note.textContent = "BattleMetrics no entregó el historial";
      list.innerHTML = '<li class="rust-player-no-server">' + escapeHtml(error.message || "No se pudieron cargar los servidores.") + '</li>';
    }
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
    submit.disabled = true;
    submit.textContent = "BUSCANDO…";
    status.textContent = "Consultando Steam y BattleMetrics (máximo 16 segundos)…";
    results.innerHTML = "";
    try {
      const response = await fetch(API, { signal: AbortSignal.timeout(16000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steamid })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo completar la búsqueda.");
      render(data);
      status.textContent = "Búsqueda completada. Se muestran solo nombres idénticos.";
    } catch (error) {
      status.textContent = error.message || "Error al buscar el jugador.";
    } finally {
      submit.disabled = false;
      submit.textContent = "BUSCAR JUGADOR ↗";
    }
  });
})();