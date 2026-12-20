(() => {
  "use strict";

  const normalize = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();

  function secondsFromDuration(value) {
    if (!value) return null;
    const match = value.match(/^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (!match) return null;
    const seconds = Number(match[1] || 0) * 86400 +
      Number(match[2] || 0) * 3600 +
      Number(match[3] || 0) * 60 +
      Number(match[4] || 0);
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null;
  }

  function formatTime(seconds) {
    return Math.floor(seconds / 3600).toLocaleString("es-CL") + ":" +
      String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  }

  // BattleMetrics muestra "Total Time Played" en la tarjeta Overview.
  // El bloque no incluye necesariamente la palabra "Rust", por eso vinculamos
  // el duration ISO al ancestro más cercano que contiene esa etiqueta.
  function findRustOverview() {
    for (const time of document.querySelectorAll("time[datetime]")) {
      const seconds = secondsFromDuration(time.getAttribute("datetime"));
      if (!seconds) continue;

      let container = time.parentElement;
      for (let depth = 0; container && depth < 6; depth++, container = container.parentElement) {
        const text = normalize(container.innerText || container.textContent);
        if (text.length <= 500 && text.includes("total time played")) {
          return { seconds, formatted: formatTime(seconds) };
        }
      }
    }
    return null;
  }

  // Puente RustLogix -> extensión. No requiere conocer el ID de la extensión.
  if (location.hostname === "guille-dotcom.github.io") {
    window.addEventListener("message", event => {
      if (event.source !== window || event.origin !== location.origin) return;
      const message = event.data;
      if (!message || message.source !== "RUSTLOGIX_WEB") return;
      if (message.type === "PING_EXTENSION") {
        window.postMessage({ source: "RUSTLOGIX_EXTENSION", type: "EXTENSION_READY", requestId: message.requestId }, location.origin);
        return;
      }
      if (message.type !== "LOOKUP_BATTLEMETRICS") return;

      chrome.runtime.sendMessage({
        type: "RUSTLOGIX_LOOKUP_PROFILE",
        requestId: String(message.requestId || ""),
        profileUrl: String(message.profileUrl || "")
      }, response => {
        const error = chrome.runtime.lastError;
        window.postMessage({
          source: "RUSTLOGIX_EXTENSION",
          type: "BATTLEMETRICS_RESULT",
          requestId: message.requestId,
          result: error ? { ok: false, error: error.message } : (response || { ok: false, error: "La extensión no respondió." })
        }, location.origin);
      });
    });
    return;
  }

  // En la pestaña temporal de BattleMetrics, leer el dato visible del Overview.
  const match = location.pathname.match(/^\/players\/(\d+)/);
  if (!match) return;
  const playerId = match[1];
  let sent = false;

  function inspect() {
    if (sent) return;
    const result = findRustOverview();
    if (!result) return;
    sent = true;
    chrome.runtime.sendMessage({
      type: "RUSTLOGIX_PROFILE_DATA",
      playerId,
      totalSeconds: result.seconds,
      formatted: result.formatted
    });
  }

  inspect();
  const observer = new MutationObserver(inspect);
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  setTimeout(inspect, 1500);
  setTimeout(inspect, 4000);
  setTimeout(() => observer.disconnect(), 22000);
})();