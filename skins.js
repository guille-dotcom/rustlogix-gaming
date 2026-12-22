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
    "tommy": "Thompson"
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
      "Thompson": "Thompson"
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

  async function autocompleteSearch(query) {
    const sequence = ++searchSequence;
    const clean = query.trim();
    if (clean.length < 2) { closeAutocomplete(); return; }
    autocomplete.innerHTML = '<div class="skins-suggestion-empty">Buscando objetos…</div>';
    autocomplete.hidden = false;
    input.setAttribute("aria-expanded", "true");
    try {
      const normalizedQuery = normalize(clean);
      const partialAlias = Object.entries(spanishAliases).find(([alias]) => alias.startsWith(normalizedQuery));
      const mapped = spanishAliases[normalizedQuery] ||
        (normalizedQuery.startsWith("puerta") ? "door" :
         normalizedQuery.startsWith("caja") ? "box" :
         partialAlias ? partialAlias[1] : clean);
      const data = await api("/items?search=" + encodeURIComponent(mapped) + "&per_page=30");
      if (sequence !== searchSequence || normalize(input.value) !== normalize(clean)) return;
      let results = Array.isArray(data.results) ? data.results : [];
      results = results.filter(item => normalize(item.category || "").indexOf("component") === -1);
      if (spanishAliases[normalize(clean)]) {
        const wanted = normalize(mapped);
        results = results.filter(item => normalize(itemName(item)) === wanted);
      }
      renderSuggestions(results.slice(0, 10));
    } catch (error) {
      if (sequence !== searchSequence) return;
      autocomplete.innerHTML = '<div class="skins-suggestion-empty">No se pudo consultar el catálogo. Inténtalo de nuevo.</div>';
      autocomplete.hidden = false;
    }
  }

  async function searchItems(query) {
    status.textContent = "Buscando objetos en el catálogo oficial…";
    itemsGrid.innerHTML = '<div class="skins-empty">Buscando objetos…</div>';
    catalogSection.hidden = true;
    itemSection.hidden = false;

    const mapped = spanishAliases[normalize(query)] || query;
    try {
      const data = await api("/items?search=" + encodeURIComponent(mapped) + "&per_page=100");
      let results = Array.isArray(data.results) ? data.results : [];
      if (spanishAliases[normalize(query)]) {
        const wanted = normalize(mapped);
        results = results.filter(item => normalize(itemName(item)) === wanted);
      } else {
        results = results.filter(item => normalize(item.category || "").indexOf("component") === -1);
      }
      renderItems(results);
      status.textContent = results.length
        ? "Selecciona un objeto para consultar todas sus skins."
        : "No hubo coincidencias. Prueba con otro nombre.";
    } catch (error) {
      itemsGrid.innerHTML = '<div class="skins-empty">No se pudo consultar el catálogo. ' + escapeHtml(error.message) + '</div>';
      status.textContent = "Error de conexión.";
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
      const marketName = skin.market_hash_name || skin.name || "";
      const marketUrl = "https://steamcommunity.com/market/listings/252490/" + encodeURIComponent(marketName);
      const priceText = skin.price == null ? "Sin precio disponible" : money(skin.price);
      const card = document.createElement("article");
      card.className = "skin-card";
      card.innerHTML =
        '<div class="skin-image"><img loading="lazy" src="' + escapeHtml(skin.icon_url_large || skin.icon_url || "") + '" alt="' + escapeHtml(skin.name || "Skin de Rust") + '"></div>' +
        '<div class="skin-card-body"><h3>' + escapeHtml(skin.name || "Skin sin nombre") + '</h3>' +
        '<div class="skin-price"><strong>' + escapeHtml(priceText) + '</strong><small>PRECIO STEAM · USD</small></div>' +
        '<a class="skin-market" href="' + escapeHtml(marketUrl) + '" target="_blank" rel="noopener noreferrer">VER EN STEAM ↗</a></div>';
      skinsGrid.append(card);
    }
  }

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