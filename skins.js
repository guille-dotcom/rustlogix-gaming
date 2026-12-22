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


  let allItemsPromise = null;
  const skinAvailability = new Map();
  const CATALOG_CACHE_KEY = "rustlogix_skins_items_v1";
  const CATALOG_CACHE_TTL = 24 * 60 * 60 * 1000;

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
      for (let page = 2; page <= pages; page++) {
        const data = await api("/items?page=" + page + "&per_page=200&sort=name");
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
    }
    const unique = new Map();
    for (const item of items) {
      if (normalize(item.category || "") === "component") continue;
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
    try {
      const data = await api("/items/" + encodeURIComponent(shortname) + "/skins?page=1&per_page=1");
      const has = Number(data.total || 0) > 0 || (Array.isArray(data.results) && data.results.length > 0);
      skinAvailability.set(shortname, has);
      return has;
    } catch (_) {
      return false;
    }
  }

  async function onlyItemsWithSkins(items, limit = 40) {
    const candidates = items.slice(0, limit);
    const found = [];
    for (let i = 0; i < candidates.length; i += 6) {
      const batch = candidates.slice(i, i + 6);
      const checks = await Promise.all(batch.map(async item => ({ item, has: await itemHasSkins(item) })));
      found.push(...checks.filter(result => result.has).map(result => result.item));
      if (found.length >= 10) break;
    }
    return found;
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
    autocomplete.innerHTML = '<div class="skins-suggestion-empty">Cargando catálogo completo y comprobando skins…</div>';
    autocomplete.hidden = false;
    input.setAttribute("aria-expanded", "true");
    try {
      const catalogue = await loadAllItems();
      if (sequence !== searchSequence || normalize(input.value) !== normalize(clean)) return;
      const matches = matchingItems(catalogue, clean);
      const withSkins = await onlyItemsWithSkins(matches, 60);
      if (sequence !== searchSequence || normalize(input.value) !== normalize(clean)) return;
      renderSuggestions(withSkins.slice(0, 10));
      if (!withSkins.length) {
        autocomplete.innerHTML = '<div class="skins-suggestion-empty">No encontramos objetos con skins para esa búsqueda. Prueba otro nombre.</div>';
      }
    } catch (error) {
      if (sequence !== searchSequence) return;
      autocomplete.innerHTML = '<div class="skins-suggestion-empty">No se pudo cargar el catálogo completo. Inténtalo de nuevo.</div>';
      autocomplete.hidden = false;
    }
  }
  async function searchItems(query) {
    status.textContent = "Cargando el catálogo completo de objetos de Rust…";
    itemsGrid.innerHTML = '<div class="skins-empty">Cargando objetos y comprobando cuáles tienen skins…</div>';
    catalogSection.hidden = true;
    itemSection.hidden = false;
    try {
      const catalogue = await loadAllItems();
      const matches = matchingItems(catalogue, query);
      status.textContent = "Catálogo completo cargado. Comprobando qué objetos tienen skins…";
      const results = await onlyItemsWithSkins(matches, 100);
      renderItems(results);
      status.textContent = results.length
        ? "Mostrando objetos que tienen skins registradas. Selecciona uno para ver su catálogo completo."
        : "No encontramos objetos con skins para esa búsqueda. Prueba con otro nombre.";
    } catch (error) {
      itemsGrid.innerHTML = '<div class="skins-empty">No se pudo consultar el catálogo completo. ' + escapeHtml(error.message) + '</div>';
      status.textContent = "Error de conexión.";
    }
  }
;