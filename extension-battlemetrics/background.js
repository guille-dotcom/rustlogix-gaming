const pendingByTab = new Map();

function closeTab(tabId) {
  chrome.tabs.remove(tabId, () => void chrome.runtime.lastError);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "RUSTLOGIX_LOOKUP_PROFILE") {
    const requestId = String(message.requestId || "");
    const profileUrl = String(message.profileUrl || "");
    if (!/^https:\/\/www\\.battlemetrics\\.com\/players\/\\d+\/?$/.test(profileUrl)) {
      sendResponse({ ok: false, error: "URL de perfil BattleMetrics no válida." });
      return false;
    }

    let finished = false;
    let tabId = null;
    const finish = result => {
      if (finished) return;
      finished = true;
      if (tabId !== null) {
        pendingByTab.delete(tabId);
        closeTab(tabId);
      }
      sendResponse(result);
    };

    const timeout = setTimeout(() => finish({
      ok: false,
      error: "BattleMetrics no mostró el tiempo total de Rust. Comprueba que el Overview esté disponible."
    }), 28000);

    const originalFinish = finish;
    const safeFinish = result => {
      clearTimeout(timeout);
      originalFinish(result);
    };

    chrome.tabs.create({ url: profileUrl, active: false }, tab => {
      if (chrome.runtime.lastError || !tab?.id) {
        safeFinish({ ok: false, error: chrome.runtime.lastError?.message || "No se pudo abrir BattleMetrics." });
        return;
      }
      tabId = tab.id;
      pendingByTab.set(tabId, { finish: safeFinish, requestId });
    });
    return true;
  }

  if (message?.type === "RUSTLOGIX_PROFILE_DATA" && sender.tab?.id) {
    const pending = pendingByTab.get(sender.tab.id);
    if (!pending) return false;
    const playerId = String(message.playerId || "");
    const totalSeconds = Number(message.totalSeconds);
    if (!/^\\d+$/.test(playerId) || !Number.isSafeInteger(totalSeconds) || totalSeconds <= 0) {
      pending.finish({ ok: false, error: "BattleMetrics devolvió un tiempo no válido." });
    } else {
      pending.finish({
        ok: true,
        playerId,
        totalSeconds,
        formatted: String(message.formatted || "")
      });
    }
    return false;
  }
  return false;
});