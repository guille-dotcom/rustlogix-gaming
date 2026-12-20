(() => {
  "use strict";

  const normalize = value => String(value || "").replace(/\\s+/g, " ").trim().toLowerCase();

  function secondsFromDuration(value) {
    if (!value) return null;
    const match = value.match(/^P(?:(\\d+(?:\\.\\d+)?)D)?T?(?:(\\d+(?:\\.\\d+)?)H)?(?:(\\d+(?:\\.\\d+)?)M)?(?:(\\d+(?:\\.\\d+)?)S)?$/i);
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

  // En BattleMetrics solo aceptamos el <time> asociado a la etiqueta exacta
  // "Rust Total Time Played". No usamos otros tiempos del perfil.
  function findRustOverview() {
    const candidates = [...document.querySelectorAll("body *")].filter(element => {
      if (element.children.length > 5) return false;
      const text = normalize(element.textContent);
      return text === "rust total time played" ||
        text === "rust total time played:" ||
        text === "rust total time played time";
    });

    for (const label of candidates) {
      let container = label;
      for (let depth = 0; container && depth < 6; depth++, container = container.parentElement) {
        const time = container.querySelector("time[datetime]");
        const seconds = secondsFromDuration(time?.getAttribute("datetime"));
        if (seconds) return { seconds, formatted: formatTime(seconds) };
      }
    }
    return null;
  }

  // Puente RustLogix -> extensión. La web nunca necesita conocer el ID de Chrome.
  if (location.hostname === "guille-dotcom.github.io") {
    window.addEventListener("message", event => {
      if (event.source !== window || event.origin !== location.origin) return;
      const message = event.data;
      if (!message || message.source !== "RUSTLOGIX_WEB" || message.type !== "LOOKUP_BATTLEMETRICS") return;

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

  // En la pestaña de BattleMetrics, leer únicamente el dato visible del Overview.
  const match = location.pathname.match(/^\\/players\\/(\\d+)/);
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