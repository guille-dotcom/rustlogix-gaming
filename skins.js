(() => {
  "use strict";

  const API = "https://rustlogix-api.gnavapalma1.workers.dev/api";
  const $ = (id) => document.getElementById(id);
  const form = $("skins-search-form");
  const input = $("skins-search-input");
  const autocomplete = $("skins-autocomplete");
  const status = $("skins-status");
  const itemsGrid = $("skins-items-grid");
  const itemCount = $("skins-item-count");
  const itemSection = $("skins-item-section");
  const catalogSection = $("skins-catalog-section");
  const selectedBox = $("skins-selected");
  const skinsGrid = $("skins-grid");
  const skinsCount = $("skins-count");
  const sortSelect = $("skins-sort");
  const backButton = $("skins-back");
  const skinNameFilter = $("skin-name-filter");
  const skinPriceFilter = $("skin-price-filter");
  const marketableFilter = $("skin-marketable");
  const tradableFilter = $("skin-tradable");
  const skin3dModal = $("skin-3d-modal");
  const skin3dFrame = $("skin-3d-frame");
  const skin3dStatus = $("skin-3d-status");
  const skin3dTitle = $("skin-3d-title");
  const skin3dExternal = $("skin-3d-external");


  const spanishAliases = {
    "puerta de chapa": "Sheet Metal Door",
    "puerta chapa": "Sheet Metal Door",
    "puerta doble de chapa": "Sheet Metal Double Door",
    "puerta doble chapa": "Sheet Metal Double Door",
    "puerta de garaje": "Garage Door",
    "puerta garaje": "Garage Door",
    "puerta blindada": "Armored Door",
    "puerta doble blindada": "Armored Double Door",
    "puerta de madera": "Wooden Door",
    "puerta doble de madera": "Wood Double Door",
    "caja grande": "Large Wooden Box",
    "caja de madera": "Wooden Box",
    "ak": "Assault Rifle",
    "ak-47": "Assault Rifle",
    "rifle de asalto": "Assault Rifle",
    "mp5": "MP5A4",
    "tommy": "Thompson",
    "arco": "bow",
    "arco de caza": "Hunting Bow",
    "arco compuesto": "Compound Bow",
    "ballesta": "Crossbow"
  };

  let currentItem = null;
  let currentSkins = [];
  let suggestions = [];
  let activeSuggestion = -1;
  let searchTimer = null;
  let searchSequence = 0;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function normalize(value) {
    return value.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function itemName(item) {
    return item.display_name || item.name || item.title || "";
  }

  function itemShortname(item) {
    return item.shortname || item.itemshortname || "";
  }

  function itemLabel(item) {
    const translations = {
      "Sheet Metal Door": "Puerta de chapa",
      "Sheet Metal Double Door": "Puerta doble de chapa",
      "Garage Door": "Puerta de garaje",
      "Armored Door": "Puerta blindada",
      "Armored Double Door": "Puerta doble blindada",
      "Wooden Door": "Puerta de madera",
      "Wood Double Door": "Puerta doble de madera",
      "Large Wooden Box": "Caja grande de madera",
      "Assault Rifle": "Rifle de asalto (AK-47)",
      "MP5A4": "MP5",
      "Thompson": "Thompson",
      "Hunting Bow": "Arco de caza",
      "Compound Bow": "Arco compuesto",
      "Crossbow": "Ballesta"
    };
    return translations[itemName(item)] || itemName(item);
  }

  function money(cents) {
    if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) {
      return "Sin precio";
    }
    return new Intl.NumberFormat("es-CL", {
      style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2
    }).format(Number(cents) / 100);
  }

  async function api(path) {
    const response = await fetch(API + path, { headers: { "Accept": "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Error consultando Rust Wiki (" + response.status + ")");
    return data;
  }



  let allItemsPromise = null;
  let completeSkinIndexPromise = null;
  const skinAvailability = new Map();
  const CATALOG_CACHE_KEY = "rustlogix_skins_items_v2";
  const SKIN_INDEX_CACHE_KEY = "rustlogix_skins_complete_index_v1";
  const CATALOG_CACHE_TTL = 6 * 60 * 60 * 1000;
  const SKIN_INDEX_CACHE_TTL = 6 * 60 * 60 * 1000;
  let nextSkinCheckAt = 0;
  const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  async function loadAllItems() {
    if (allItemsPromise) return allItemsPromise;
    allItemsPromise = (async () => {
      try {
        const cached = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || "null");
        if (cached && Date.now() - cached.savedAt < CATALOG_CACHE_TTL && Array.isArray(cached.items) && cached.items.length) return cached.items;
      } catch (_) {}
      const first = await api("/items?page=1&per_page=200&sort=name");
      let items = Array.isArray(first.results) ? first.results : [];
      const pages = Math.max(1, Number(first.pages) || 1);
      const restPages = await Promise.all(
        Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
          api("/items?page=" + (index + 2) + "&per_page=200&sort=name")
        )
      );
      for (const data of restPages) {
        if (Array.isArray(data.results)) items = items.concat(data.results);
      }
      try { localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items })); } catch (_) {}
      return items;
    })();
    try { return await allItemsPromise; } catch (error) { allItemsPromise = null; throw error; }
  }

  function matchingItems(items, query) {
    const q = normalize(query);
    const mapped = spanishAliases[q];
    const terms = mapped ? [normalize(mapped)] : [q];
    if (!mapped && q.length >= 3) {
      const alias = Object.entries(spanishAliases).find(([key]) => key.startsWith(q));
      if (alias) terms.push(normalize(alias[1]));
      if (q.startsWith("puerta")) terms.push("door");
      if (q.startsWith("caja")) terms.push("box");
      if (q.startsWith("arco")) terms.push("bow");
    }
    const unique = new Map();
    for (const item of items) {
      const name = normalize(itemName(item));
      const short = normalize(itemShortname(item));
      let score = 0;
      for (const term of terms) {
        if (!term) continue;
        if (name === term) score = Math.max(score, 100);
        else if (name.startsWith(term)) score = Math.max(score, 80);
        else if (name.includes(term)) score = Math.max(score, 60);
        else if (short.includes(term)) score = Math.max(score, 45);
      }
      if (score) unique.set(itemShortname(item), { item, score });
    }
    return [...unique.values()].sort((a,b) => b.score - a.score || itemName(a.item).localeCompare(itemName(b.item), "es")).map(x => x.item);
  }

  async function itemHasSkins(item) {
    const shortname = itemShortname(item);
    if (skinAvailability.has(shortname)) return skinAvailability.get(shortname);
    const now = Date.now();
    const wait = Math.max(0, nextSkinCheckAt - now);
    nextSkinCheckAt = Math.max(now, nextSkinCheckAt) + 90;
    if (wait) await pause(wait);
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const data = await api("/items/" + encodeURIComponent(shortname) + "/skins?page=1&per_page=1");
        const has = Number(data.total || 0) > 0 || (Array.isArray(data.results) && data.results.length > 0);
        skinAvailability.set(shortname, has);
        return has;
      } catch (error) {
        lastError = error;
        if (attempt === 0) await pause(700);
      }
    }
    throw lastError || new Error("No se pudo comprobar " + shortname);
  }

  async function getCompleteSkinIndex(onProgress) {
    if (completeSkinIndexPromise) return completeSkinIndexPromise;
    completeSkinIndexPromise = (async () => {
      try {
        const cached = JSON.parse(localStorage.getItem(SKIN_INDEX_CACHE_KEY) || "null");
        if (cached && Date.now() - cached.savedAt < SKIN_INDEX_CACHE_TTL && Array.isArray(cached.items)) {
          for (const item of cached.items) skinAvailability.set(itemShortname(item), true);
          return cached.items;
        }
      } catch (_) {}
      const catalogue = await loadAllItems();
      const found = [];
      let completed = 0;
      const total = catalogue.length;
      let cursor = 0;
      async function worker() {
        while (true) {
          const index = cursor++;
          if (index >= total) return;
          const item = catalogue[index];
          const has = await itemHasSkins(item);
          if (has) found.push(item);
          completed++;
          if (onProgress && (completed % 20 === 0 || completed === total)) onProgress(completed, total, found.length);
        }
      }
      await Promise.all(Array.from({ length: 12 }, () => worker()));
      found.sort((a,b) => itemName(a).localeCompare(itemName(b), "es"));
      try { localStorage.setItem(SKIN_INDEX_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items: found })); } catch (_) {}
      return found;
    })();
    try { return await completeSkinIndexPromise; }
    catch (error) { completeSkinIndexPromise = null; throw error; }
  }

  function renderItems(items) {
    itemsGrid.replaceChildren();
    if (!items.length) {
      itemsGrid.innerHTML = '<div class="skins-empty">No encontramos objetos con ese nombre. Prueba otra búsqueda.</div>';
      itemCount.textContent = "0 OBJETOS";
      return;
    }
    itemCount.textContent = items.length + " OBJETO(S) ENCONTRADO(S)";
    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "skins-item";
      button.innerHTML = '<img loading="lazy" src="' + escapeHtml(item.icon_url || "") + '" alt=""><span><strong>' +
        escapeHtml(itemLabel(item)) + '</strong><small>' + escapeHtml(item.category || "Rust") +
        " · " + escapeHtml(itemShortname(item)) + '</small></span>';
      button.addEventListener("click", () => openCatalog(item));
      itemsGrid.append(button);
    }
  }

  function closeAutocomplete() {
    autocomplete.hidden = true;
    input.setAttribute("aria-expanded", "false");
    activeSuggestion = -1;
  }

  function renderSuggestions(items) {
    suggestions = items;
    activeSuggestion = -1;
    autocomplete.replaceChildren();
    if (!items.length) {
      autocomplete.innerHTML = '<div class="skins-suggestion-empty">No se encontraron objetos. Prueba otro nombre.</div>';
      autocomplete.hidden = false;
      input.setAttribute("aria-expanded", "true");
      return;
    }
    for (const item of items) {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "skins-suggestion";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      option.innerHTML = '<img loading="lazy" src="' + escapeHtml(item.icon_url || "") + '" alt=""><span><strong>' + escapeHtml(itemLabel(item)) + '</strong><small>' + escapeHtml(item.category || "Rust") + " · " + escapeHtml(itemShortname(item)) + '</small></span>';
      option.addEventListener("click", () => { input.value = itemLabel(item); closeAutocomplete(); openCatalog(item); });
      autocomplete.append(option);
    }
    autocomplete.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  async function findSkinnedMatches(query, onProgress) {
    const catalogue = await loadAllItems();
    const matches = matchingItems(catalogue, query).slice(0, 40);
    const found = [];
    let completed = 0;
    const total = matches.length;
    let cursor = 0;
    async function worker() {
      while (true) {
        const index = cursor++;
        if (index >= total) return;
        const item = matches[index];
        try {
          if (await itemHasSkins(item)) found.push(item);
        } catch (_) {
          // Un fallo puntual al consultar un objeto no bloquea el resto de resultados.
        }
        completed++;
        if (onProgress) onProgress(completed, total, found.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, total) }, () => worker()));
    return found.sort((a,b) => itemName(a).localeCompare(itemName(b), "es"));
  }

  async function autocompleteSearch(query) {
    const sequence = ++searchSequence;
    const clean = query.trim();
    if (clean.length < 2) { closeAutocomplete(); return; }
    autocomplete.innerHTML = '<div class="skins-suggestion-empty">Buscando objetos…</div>';
    autocomplete.hidden = false;
    input.setAttribute("aria-expanded", "true");
    try {
      const matches = await findSkinnedMatches(clean, (done, total, found) => {
        if (sequence === searchSequence) autocomplete.innerHTML =
          '<div class="skins-suggestion-empty">Comprobando coincidencias: ' + done + ' de ' + total + ' · ' + found + ' con skins…</div>';
      });
      if (sequence !== searchSequence || normalize(input.value) !== normalize(clean)) return;
      renderSuggestions(matches.slice(0, 10));
      if (!matches.length) autocomplete.innerHTML = '<div class="skins-suggestion-empty">No encontramos objetos con skins para esa búsqueda. Prueba otro nombre.</div>';
    } catch (error) {
      if (sequence !== searchSequence) return;
      autocomplete.innerHTML = '<div class="skins-suggestion-empty">No se pudo consultar el catálogo. Inténtalo de nuevo.</div>';
      autocomplete.hidden = false;
    }
  }

  async function searchItems(query) {
    status.textContent = "Buscando coincidencias en el catálogo de Rust…";
    itemsGrid.innerHTML = '<div class="skins-empty">Buscando objetos que coincidan y comprobando sus skins…</div>';
    catalogSection.hidden = true;
    itemSection.hidden = false;
    try {
      const results = await findSkinnedMatches(query, (done, total, found) => {
        status.textContent = "Comprobando coincidencias: " + done + " de " + total + " · " + found + " con skins…";
      });
      renderItems(results);
      status.textContent = results.length
        ? "Selecciona un objeto para consultar todas sus skins y precios."
        : "No encontramos objetos con skins para esa búsqueda. Prueba con otro nombre.";
    } catch (error) {
      itemsGrid.innerHTML = '<div class="skins-empty">No se pudo consultar el catálogo. ' + escapeHtml(error.message) + '</div>';
      status.textContent = "Error al buscar objetos.";
    }
  }
  async function openCatalog(item) {
    currentItem = item;
    currentSkins = [];
    itemSection.hidden = true;
    catalogSection.hidden = false;
    selectedBox.innerHTML =
      '<div class="skins-selected-top"><img src="' + escapeHtml(item.icon_url || "") + '" alt=""><div><div class="eyebrow">OBJETO SELECCIONADO</div><h2>' +
      escapeHtml(itemLabel(item)) + '</h2><p>' + escapeHtml(itemShortname(item)) + '</p></div></div>';
    skinsGrid.innerHTML = '<div class="skins-empty">Cargando todas las skins y sus precios…</div>';
    skinsCount.textContent = "CONSULTANDO CATÁLOGO";
    status.textContent = "Obteniendo skins de " + itemLabel(item) + "…";

    try {
      const first = await api("/items/" + encodeURIComponent(itemShortname(item)) + "/skins?page=1&per_page=200");
      let all = Array.isArray(first.results) ? first.results : [];
      const pages = Math.max(1, Number(first.pages) || 1);
      for (let page = 2; page <= pages; page++) {
        const next = await api("/items/" + encodeURIComponent(itemShortname(item)) + "/skins?page=" + page + "&per_page=200");
        if (Array.isArray(next.results)) all = all.concat(next.results);
      }
      currentSkins = all;
      renderSkins();
      status.textContent = "Catálogo cargado. Los precios se muestran en USD.";
    } catch (error) {
      skinsGrid.innerHTML = '<div class="skins-empty">No se pudieron cargar las skins. ' + escapeHtml(error.message) + '</div>';
      skinsCount.textContent = "ERROR AL CARGAR";
      status.textContent = "No se pudo completar la consulta.";
    }
  }

  function renderSkins() {
    const mode = sortSelect.value;
    const nameQuery = normalize(skinNameFilter.value);
    const priceMode = skinPriceFilter.value;
    let skins = currentSkins.filter(skin => {
      if (nameQuery && !normalize(skin.name || "").includes(nameQuery)) return false;
      if (marketableFilter.checked && !skin.marketable) return false;
      if (tradableFilter.checked && !skin.tradable) return false;
      const price = skin.price == null ? null : Number(skin.price) / 100;
      if (priceMode === "free" && price !== null && price !== 0) return false;
      if (priceMode === "under1" && (price === null || price >= 1)) return false;
      if (priceMode === "1to5" && (price === null || price < 1 || price > 5)) return false;
      if (priceMode === "5to20" && (price === null || price < 5 || price > 20)) return false;
      if (priceMode === "over20" && (price === null || price <= 20)) return false;
      return true;
    });
    skins.sort((a, b) => {
      const ap = a.price == null ? Number.POSITIVE_INFINITY : Number(a.price);
      const bp = b.price == null ? Number.POSITIVE_INFINITY : Number(b.price);
      if (mode === "name") return String(a.name || "").localeCompare(String(b.name || ""), "es");
      if (mode === "popular") return Number(b.subscriptions || 0) - Number(a.subscriptions || 0);
      if (mode === "expensive") return bp - ap;
      return ap - bp;
    });
    skinsGrid.replaceChildren();
    skinsCount.textContent = skins.length + " DE " + currentSkins.length + " SKINS";
    if (!skins.length) {
      skinsGrid.innerHTML = '<div class="skins-empty">No hay skins que coincidan con esos filtros. Prueba a cambiarlos.</div>';
      return;
    }
    for (const skin of skins) {
      const skinId = skin.itemdefid ?? skin.item_def_id ?? skin.id;

      const marketName = skin.market_hash_name || skin.name || "";
      const marketUrl = "https://steamcommunity.com/market/listings/252490/" + encodeURIComponent(marketName);
      const priceText = skin.price == null ? "Sin precio disponible" : money(skin.price);
      const card = document.createElement("article");
      card.className = "skin-card";
      card.innerHTML =
        '<div class="skin-image"><img loading="lazy" src="' + escapeHtml(skin.icon_url_large || skin.icon_url || "") + '" alt="' + escapeHtml(skin.name || "Skin de Rust") + '"></div>' +
        '<div class="skin-card-body"><h3>' + escapeHtml(skin.name || "Skin sin nombre") + '</h3>' +
        '<div class="skin-price"><strong>' + escapeHtml(priceText) + '</strong><small>PRECIO STEAM · USD</small></div>' +
        '<a class="skin-market" href="' + escapeHtml(marketUrl) + '" target="_blank" rel="noopener noreferrer">VER EN STEAM ↗</a>' +
        (skinId != null && String(skinId).trim() ? '<button class="skin-view-3d" type="button" data-skin-id="' + escapeHtml(skinId) + '">VER EN 3D ↗</button>' : '') +
        '</div>';
      skinsGrid.append(card);
    }
  }


  function openSkin3D(skinId, skinName) {
    if (!currentItem || !skin3dModal) return;
    const shortname = itemShortname(currentItem);
    const isWeapon = /^(rifle\\.|pistol\\.|smg\\.|shotgun\\.|bow\\.|crossbow|rocket\\.launcher|multiplegrenadelauncher|flamethrower|speargun|knife\\.|mace|hatchet|pickaxe|salvaged\\.|chainsaw|jackhammer|spear)/i.test(shortname);
    skin3dTitle.textContent = skinName || "Vista 3D de la skin";
    skin3dStatus.hidden = false;
    skin3dFrame.src = "about:blank";
    const skinPage = "https://rust.wiki/skin/" + encodeURIComponent(skinId);
    if (isWeapon) {
      // Skin Lab usa el slot 6 para armas. Este enlace reproduce el botón
      // "Open in Skin Lab" de la ficha de Year of the Rabbit AR.
      const viewerUrl = "https://rust.wiki/skin-lab?o=6:" + encodeURIComponent(shortname) + ":" + encodeURIComponent(skinId) + "&mode=outfit";
      skin3dExternal.href = viewerUrl;
      skin3dStatus.textContent = "Cargando modelo 3D desde los archivos del juego…";
      skin3dFrame.src = viewerUrl;
    } else {
      skin3dExternal.href = skinPage;
      skin3dStatus.textContent = "Para esta categoría abre la ficha de la skin y pulsa «Open in Skin Lab».";
      skin3dFrame.src = skinPage;
    }
    skin3dModal.hidden = false;
    document.body.classList.add("skin-3d-open");
  }

  skin3dFrame?.addEventListener("load", () => {
    if (skin3dFrame.src && skin3dFrame.src !== "about:blank") {
      // Si el sitio permite mostrar el visor embebido, retiramos el mensaje.
      skin3dStatus.hidden = true;
    }
  });

  function closeSkin3D() {
    if (!skin3dModal) return;
    skin3dModal.hidden = true;
    skin3dFrame.src = "about:blank";
    document.body.classList.remove("skin-3d-open");
  }

  skinsGrid.addEventListener("click", (event) => {
    const button = event.target.closest(".skin-view-3d");
    if (!button) return;
    const card = button.closest(".skin-card");
    const name = card?.querySelector("h3")?.textContent || "Vista 3D de la skin";
    openSkin3D(button.dataset.skinId, name);
  });
  skin3dModal?.addEventListener("click", (event) => {
    if (event.target.closest("[data-skin-3d-close]")) closeSkin3D();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && skin3dModal && !skin3dModal.hidden) closeSkin3D();
  });

  input.addEventListener("input", () => {
    clearTimeout(searchTimer);
    suggestions = [];
    activeSuggestion = -1;
    searchTimer = setTimeout(() => autocompleteSearch(input.value), 250);
  });
  input.addEventListener("keydown", (event) => {
    if (autocomplete.hidden || !suggestions.length) {
      if (event.key === "Enter") { event.preventDefault(); autocompleteSearch(input.value); }
      return;
    }
    if (event.key === "ArrowDown") { event.preventDefault(); activeSuggestion = Math.min(activeSuggestion + 1, suggestions.length - 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); activeSuggestion = Math.max(activeSuggestion - 1, 0); }
    else if (event.key === "Escape") { closeAutocomplete(); return; }
    else if (event.key === "Enter") {
      event.preventDefault();
      const item = suggestions[activeSuggestion >= 0 ? activeSuggestion : 0];
      if (item) { input.value = itemLabel(item); closeAutocomplete(); openCatalog(item); }
      return;
    } else return;
    [...autocomplete.querySelectorAll(".skins-suggestion")].forEach((option, index) => option.setAttribute("aria-selected", index === activeSuggestion ? "true" : "false"));
  });
  document.addEventListener("click", (event) => { if (!event.target.closest("#skins-search-form")) closeAutocomplete(); });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    if (suggestions.length) {
      const chosen = suggestions.find(item => normalize(itemLabel(item)) === normalize(query)) || suggestions[0];
      input.value = itemLabel(chosen); closeAutocomplete(); openCatalog(chosen);
    } else autocompleteSearch(query);
  });
  sortSelect.addEventListener("change", renderSkins);
  skinNameFilter.addEventListener("input", renderSkins);
  skinPriceFilter.addEventListener("change", renderSkins);
  marketableFilter.addEventListener("change", renderSkins);
  tradableFilter.addEventListener("change", renderSkins);
  backButton.addEventListener("click", () => {
    catalogSection.hidden = true;
    itemSection.hidden = false;
    status.textContent = "Selecciona otro objeto o realiza una nueva búsqueda.";
  });

  // Comprobación ligera del Worker al abrir la página.
  api("/items?search=door&per_page=1")
    .then(() => { status.textContent = "Conexión activa con Rust Wiki. Busca un objeto para empezar."; })
    .catch(() => { status.textContent = "No se pudo verificar la conexión con Rust Wiki. Intenta buscar igualmente."; });
})();