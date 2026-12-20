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

  function relativeDate(value) {
    if (!value) return "No disponible";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "No disponible";
    const seconds = Math.round((date.getTime() - Date.now()) / 1000);
    const units = [
      ["year", 31536000], ["month", 2592000], ["week", 604800],
      ["day", 86400], ["hour", 3600], ["minute", 60]
    ];
    const formatter = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
    for (const [unit, size] of units) {
      if (Math.abs(seconds) >= size || unit === "minute") return formatter.format(Math.round(seconds / size), unit);
    }
    return "ahora";
  }



  let extensionAvailabilityPromise = null;

  function hasRustLogixExtension() {
    if (extensionAvailabilityPromise) return extensionAvailabilityPromise;
    extensionAvailabilityPromise = new Promise(resolve => {
      const requestId = "rl-ping-" + Date.now() + "-" + Math.random().toString(36).slice(2);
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
      window.postMessage({
        source: "RUSTLOGIX_WEB",
        type: "PING_EXTENSION",
        requestId
      }, location.origin);
    });
    return extensionAvailabilityPromise;
  }

  function lookupOverviewWithExtension(player) {
    return new Promise(async resolve => {
      const available = await hasRustLogixExtension();
      if (!available) {
        resolve({ ok: false, error: "Instala y activa la extensión RustLogix en Chrome para consultar el Overview." });
        return;
      }
      const requestId = "rl-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      const profileUrl = "https://www.battlemetrics.com/players/" + encodeURIComponent(player.id);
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
        if (message?.source !== "RUSTLOGIX_EXTENSION" ||
            message.type !== "BATTLEMETRICS_RESULT" ||
            message.requestId !== requestId) return;
        finish(message.result || { ok: false, error: "Respuesta vacía de la extensión." });
      };
      const timer = setTimeout(() => finish({
        ok: false,
        error: "La extensión no respondió. Comprueba que esté instalada y activada."
      }), 32000);
      window.addEventListener("message", onMessage);
      window.postMessage({
        source: "RUSTLOGIX_WEB",
        type: "LOOKUP_BATTLEMETRICS",
        requestId,
        profileUrl
      }, location.origin);
    });
  }

  async function loadRustOverview(player) {
    const card = [...results.querySelectorAll(".rust-player-result")].find(el =>
      el.querySelector(".rust-player-profile-link")?.href === player.profileUrl
    );
    const total = card?.querySelector(".rust-player-rust-total");
    if (!total) return;
    total.textContent = "Consultando BattleMetrics…";
    const result = await lookupOverviewWithExtension(player);
    if (result?.ok && Number.isFinite(Number(result.totalSeconds))) {
      const seconds = Number(result.totalSeconds);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      total.textContent = hours.toLocaleString("es-CL") + ":" + String(minutes).padStart(2, "0");
      total.title = "Total Rust leído del Overview de BattleMetrics";
    } else {
      total.textContent = "No disponible";
      total.title = result?.error || "No se pudo obtener el total desde BattleMetrics.";
    }
  }

  function reorderPlayerCards() {
    const cards = [...results.querySelectorAll(".rust-player-result")];
    cards.sort((a, b) => {
      const onlineDifference = Number(b.dataset.online === "true") - Number(a.dataset.online === "true");
      return onlineDifference || Number(a.dataset.originalOrder) - Number(b.dataset.originalOrder);
    });
    cards.forEach((card, index) => {
      results.insertBefore(card, results.querySelector(".rust-player-disclaimer"));
      const label = card.querySelector(".rust-player-result-heading small");
      if (label) label.textContent = "COINCIDENCIA #" + (index + 1);
    });
  }

  function render(data) {
    const steam = data.steam;
    const cards = (data.matches || []).map((player, index) => {
      const servers = player.servers === null
        ? '<li class="rust-player-no-server">Consultando servidores…</li>'
        : (player.servers || []).length
          ? player.servers.map((server, i) => `<li><a href="${escapeHtml(server.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(server.name)}</a></li>`).join("")
          : '<li class="rust-player-no-server">No hay sesiones recientes disponibles para mostrar.</li>';
      return `
        <article class="rust-player-result" data-online="false" data-original-order="${index}">
          <div class="rust-player-result-heading"><div><small>COINCIDENCIA #${index + 1}</small><h3>${escapeHtml(player.name)}</h3></div><span> NOMBRE IDÉNTICO </span></div>
          <div class="rust-player-online-banner" aria-live="polite"><i class="rust-player-active-dot"></i><span><strong>EN LÍNEA AHORA</strong><small>Este jugador tiene una sesión activa en Rust</small></span></div>
          <div class="rust-player-overview" aria-label="BattleMetrics player overview">
            <h4>Resumen de ${escapeHtml(player.name)}</h4>
            <section><h5>Detalles</h5><dl><div><dt>Primera vez visto</dt><dd class="rust-player-first-seen">Consultando…</dd></div><div><dt>Última vez visto</dt><dd class="rust-player-last-seen">Consultando…</dd></div></dl></section>
            <section class="rust-player-game-section"><h5>Tiempo jugado por juego</h5><div class="rust-player-game-card"><b>Rust</b><small>Tiempo registrado en servidores (aprox.)</small><strong class="rust-player-rust-total">Consultando…</strong><dl><div><dt>Primera vez visto</dt><dd class="rust-player-rust-first">No disponible</dd></div><div><dt>Última vez visto</dt><dd class="rust-player-rust-last">No disponible</dd></div></dl></div></section>
          </div>
          <div class="rust-player-server-heading">ÚLTIMOS 3 SERVIDORES REGISTRADOS</div>
          <ol>${servers}</ol>
          <a class="rust-player-profile-link" href="${escapeHtml(player.profileUrl)}" target="_blank" rel="noopener noreferrer">ABRIR PERFIL EN BATTLEMETRICS ↗</a>
        </article>`;
    }).join("");
    results.innerHTML = `
      <div class="rust-player-steam-profile">
        ${steam.avatar ? `<img src="${escapeHtml(steam.avatar)}" alt="">` : '<div class="rust-player-avatar-fallback">STEAM</div>'}
        <div><small>PERFIL DE STEAM</small><h3>${escapeHtml(steam.name)}</h3><p class="rust-player-steam-hours"><span>Rust en Steam</span><strong>${steam.rustHours !== null && steam.rustHours !== undefined ? Number(steam.rustHours).toLocaleString("es-CL", { maximumFractionDigits: 1 }) + " h" : "No disponible"}</strong></p><a href="${escapeHtml(steam.profileUrl)}" target="_blank" rel="noopener noreferrer">VER PERFIL ↗</a></div>
      </div>
      <div class="rust-player-matches-heading"><b>${data.matches.length}</b> COINCIDENCIAS EXACTAS EN BATTLEMETRICS</div>
      ${cards || '<p class="rust-player-empty">No se encontraron perfiles con ese nombre exacto en BattleMetrics.</p>'}
      <p class="rust-player-disclaimer">La coincidencia se basa en el nombre público actual de Steam. No demuestra por sí sola que el perfil de BattleMetrics pertenezca a esa cuenta de Steam.</p>`;
    (async () => {
      const players = data.matches || [];
      let nextIndex = 0;
      const worker = async () => {
        while (nextIndex < players.length) {
          const player = players[nextIndex++];
          // Los servidores devuelven también la suma estimada de tiempo Rust.
          await loadServers(player);
        }
      };
      // Cinco perfiles simultáneos evitan la espera acumulada sin abrir diez pestañas a la vez.
      await Promise.all(Array.from(
        { length: Math.min(5, players.length) },
        () => worker()
      ));
    })();
  }

  async function loadServers(player) {
    const card = [...results.querySelectorAll(".rust-player-result")].find(el => el.querySelector(".rust-player-profile-link")?.href === player.profileUrl);
    if (!card) return;
    const list = card.querySelector("ol");
    try {
      const response = await fetch(API.replace("/search", "/" + encodeURIComponent(player.id) + "/servers"), { signal: AbortSignal.timeout(35000) });
      const data = await response.json();
      if (!response.ok) {
        const diagnostics = (data.attempts || []).map(item =>
          item.endpoint + ": HTTP " + item.status + (item.detail ? " (" + item.detail + ")" : "")
        ).join(" | ");
        if (response.status === 429) throw new Error("BattleMetrics limitó temporalmente las consultas. Espera unos segundos y vuelve a intentarlo.");
        throw new Error([data.error, diagnostics].filter(Boolean).join(" — ") || "No se pudieron cargar los servidores.");
      }
      const profile = data.profile || {};
      const rustTotal = card.querySelector(".rust-player-rust-total");
      if (rustTotal) {
        if (Number.isFinite(Number(data.totalRustPlaytime)) && data.totalRustPlaytime !== null) {
          const totalMinutes = Number(data.totalRustPlaytime);
          const totalHours = Math.floor(totalMinutes / 60);
          const remainingMinutes = totalMinutes % 60;
          rustTotal.textContent = totalHours.toLocaleString("es-CL") + ":" + String(remainingMinutes).padStart(2, "0");
          rustTotal.title = "Suma aproximada del tiempo registrado en servidores Rust; puede ser inferior al Overview de BattleMetrics.";
        } else if (data.rustPlaytimeStatus === "no_rust_servers" && Number(data.rustServerCount) === 0) {
          rustTotal.textContent = "Sin registros de servidores Rust";
          rustTotal.title = "BattleMetrics no devolvió servidores identificados como Rust para este perfil.";
        } else {
          rustTotal.textContent = "No se pudo consultar";
          rustTotal.title = "BattleMetrics no entregó datos suficientes para confirmar servidores Rust o calcular una estimación.";
        }
      }
      const firstSeen = card.querySelector(".rust-player-first-seen");
      const lastSeen = card.querySelector(".rust-player-last-seen");
      const rustFirst = card.querySelector(".rust-player-rust-first");
      const rustLast = card.querySelector(".rust-player-rust-last");
      if (firstSeen) firstSeen.textContent = relativeDate(profile.firstSeen);
      if (lastSeen) lastSeen.textContent = relativeDate(profile.lastSeen);
      if (rustFirst) rustFirst.textContent = relativeDate(profile.firstSeen);
      if (rustLast) rustLast.textContent = relativeDate(profile.lastSeen);
      // El tiempo mostrado es una suma aproximada de los registros por servidor.
      list.innerHTML = (data.servers || []).length
        ? data.servers.map((server, i) => {
          const lastSeen = server.active
            ? "Activo ahora (sesión sin hora de cierre)"
            : server.lastSeen
              ? "Última vez visto: " + new Date(server.lastSeen).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
              : "Última actividad: fecha no disponible";
          const activeIndicator = server.active ? '<i class="rust-player-active-dot" aria-label="Sesión activa"></i>' : "";
          return `<li><div class="rust-player-server-info"><a href="${escapeHtml(server.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(server.name)}</a><small class="${server.active ? "is-active" : ""}">${activeIndicator}${escapeHtml(lastSeen)}</small></div></li>`;
        }).join("")
        : '<li class="rust-player-no-server">No hay sesiones recientes disponibles.</li>';
      const isOnline = (data.servers || []).some(server => server.active === true);
      card.dataset.online = String(isOnline);
      card.classList.toggle("is-online", isOnline);
      reorderPlayerCards();
    } catch (error) {
      const rustTotal = card.querySelector(".rust-player-rust-total");
      if (rustTotal) {
        rustTotal.textContent = "No se pudo consultar";
        rustTotal.title = error.message || "Falló la consulta a BattleMetrics.";
      }
      const firstSeen = card.querySelector(".rust-player-first-seen");
      const lastSeen = card.querySelector(".rust-player-last-seen");
      if (firstSeen) firstSeen.textContent = "No disponible";
      if (lastSeen) lastSeen.textContent = "No disponible";
      list.innerHTML = '<li class="rust-player-no-server">' + escapeHtml(error.message || "No se pudieron cargar los servidores.") + '</li>';
      card.dataset.online = "false";
      card.classList.remove("is-online");
      reorderPlayerCards();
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