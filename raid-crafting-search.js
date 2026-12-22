(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const category = $("raid-craft-category");
  const search = $("raid-craft-search");
  const select = $("raid-craft-item");
  const amount = $("raid-craft-amount");
  const result = $("raid-craft-result");
  if (!category || !search || !select || !amount || !result) return;

  const categoryLabels = {
    all: "Todas las categorías",
    explosives: "Explosivos",
    ammo: "Munición",
    weapons: "Armas",
    tools: "Herramientas",
    components: "Componentes",
    electrical: "Electricidad",
    construction: "Construcción",
    deployables: "Desplegables",
    attire: "Ropa y armadura",
    food: "Comida",
    medical: "Medicina",
    resources: "Recursos y materiales",
    traps: "Trampas y defensas",
    fun: "Diversión",
    misc: "Otros objetos"
  };
  const categoryMap = {
    weapons: "weapons", tools: "tools", components: "components",
    electrical: "electrical", construction: "construction", attire: "attire",
    food: "food", medical: "medical", resources: "resources", traps: "traps",
    fun: "fun", misc: "misc", items: "deployables", ammo: "ammo"
  };
  const fmt = n => Number.isInteger(n) ? n.toLocaleString("es-CL") : n.toLocaleString("es-CL", {maximumFractionDigits: 2});
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const titleCase = s => String(s || "").replace(/^workbench(\d)$/, "Banco de trabajo nivel $1");
  const dataUrl = "raid-crafting-data.json?v=1";

  function expandRecipe(shortname, quantity, totals, stack, context) {
    const recipe = context.byShort.get(shortname);
    if (!recipe || !recipe.i?.length || stack.has(shortname)) {
      totals[shortname] = (totals[shortname] || 0) + quantity;
      return;
    }
    const batches = Math.ceil(quantity / recipe.a);
    const nextStack = new Set(stack);
    nextStack.add(shortname);
    if (shortname === "gunpowder") context.gunpowder += recipe.a * batches;
    for (const [ingredient, perBatch] of recipe.i) {
      let needed = perBatch * batches;
      if (context.mixTable && shortname === "gunpowder" && ingredient === "charcoal") needed *= 2 / 3;
      expandRecipe(ingredient, needed, totals, nextStack, context);
    }
  }

  function calculate(item, requested, byShort, names) {
    const batches = Math.ceil(requested / item.a);
    const produced = batches * item.a;
    const manual = {}, mixed = {};
    const manualContext = {byShort, gunpowder: 0, mixTable: false};
    const mixContext = {byShort, gunpowder: 0, mixTable: true};
    for (const [ingredient, perBatch] of item.i) {
      expandRecipe(ingredient, perBatch * batches, manual, new Set([item.s]), manualContext);
      expandRecipe(ingredient, perBatch * batches, mixed, new Set([item.s]), mixContext);
    }

    // Conserva el origen de cada material base para explicar por qué hace falta.
    const origins = {};
    function trace(shortname, quantity, stack, context, parentPath) {
      const recipe = byShort.get(shortname);
      if (!recipe || !recipe.i?.length || stack.has(shortname)) {
        (origins[shortname] ||= []).push({quantity, reason: parentPath.length
          ? "Para fabricar " + parentPath[parentPath.length - 1]
          : "Ingrediente directo de " + item.n});
        return;
      }
      const count = Math.ceil(quantity / recipe.a);
      const nextStack = new Set(stack);
      nextStack.add(shortname);
      const path = parentPath.concat(recipe.n + " × " + fmt(count));
      for (const [ingredient, perBatch] of recipe.i) {
        let needed = perBatch * count;
        if (context.mixTable && shortname === "gunpowder" && ingredient === "charcoal") needed *= 2 / 3;
        trace(ingredient, needed, nextStack, context, path);
      }
    }
    for (const [ingredient, perBatch] of item.i) {
      trace(ingredient, perBatch * batches, new Set([item.s]), manualContext, []);
    }

    const sulfur = manual.sulfur || 0;
    const rows = Object.entries(manual)
      .filter(([key, value]) => value > 0 && key !== "charcoal")
      .map(([key, value]) => [names[key] || key, value, key, origins[key] || []]);
    const manualCharcoal = manual.charcoal || 0;
    const mixedCharcoal = mixed.charcoal || 0;
    if (manualCharcoal > 0) {
      rows.push(["Carbón · fabricación manual", manualCharcoal, "charcoal-manual",
        origins.charcoal || []]);
      if (mixedCharcoal < manualCharcoal) rows.push(["Carbón · mesa de mezclas", mixedCharcoal, "charcoal-mix",
        [{quantity: mixedCharcoal, reason: "Alternativa para producir la pólvora en mesa de mezclas"}]]);
    }
    rows.sort((a,b) => a[0].localeCompare(b[0], "es"));
    return {batches, produced, sulfur, rows, gunpowder: manualContext.gunpowder};
  }

  fetch(dataUrl, {cache: "no-cache"})
    .then(response => {
      if (!response.ok) throw new Error("No se pudo cargar la base de recetas (" + response.status + ").");
      return response.json();
    })
    .then(data => {
      const names = data.names || {};
      const byShort = new Map(data.items.map(item => [item.s, item]));
      const prepared = data.items.map(item => {
        const calc = calculate(item, 1, byShort, names);
        const category = item.c === "ammo" ? "ammo" : (calc.sulfur > 0 ? "explosives" : (categoryMap[item.c] || "misc"));
        return {...item, category, calc};
      }).sort((a,b) => a.n.localeCompare(b.n, "es"));

      category.innerHTML = Object.entries(categoryLabels)
        .map(([value,label]) => '<option value="' + value + '">' + esc(label) + '</option>').join("");

      function populate() {
        const q = search.value.trim().toLocaleLowerCase("es");
        const selectedCategory = category.value || "all";
        const filtered = prepared.filter(item =>
          (selectedCategory === "all" || item.category === selectedCategory) &&
          (item.n + " " + item.en + " " + item.s).toLocaleLowerCase("es").includes(q)
        );
        const current = select.value;
        select.innerHTML = filtered.map(item =>
          '<option value="' + esc(item.s) + '">' + esc(item.n) + (item.n !== item.en ? " · " + esc(item.en) : "") + '</option>'
        ).join("");
        if (filtered.some(item => item.s === current)) select.value = current;
        if (!filtered.length) {
          result.innerHTML = '<p class="raid-materials-empty">No hay objetos fabricables que coincidan con esa búsqueda.</p>';
          return;
        }
        render();
      }

      function render() {
        const item = prepared.find(x => x.s === select.value);
        if (!item) return;
        const requested = Math.max(1, Math.min(9999, Math.floor(Number(amount.value) || 1)));
        const calc = calculate(item, requested, byShort, names);
        const categoryName = categoryLabels[item.category] || "Fabricación";
        const bench = item.b ? titleCase(item.b) : "Sin banco de trabajo";
        const blueprint = item.bp ? "Plano predeterminado" : (item.r ? "Requiere aprender el plano" : "No requiere plano investigable");
        const sulfurHeader = (item.category === "ammo" || item.category === "explosives") && calc.sulfur > 0
          ? '<strong>' + fmt(calc.sulfur) + ' <small>AZUFRE TOTAL</small></strong>' : "";
        const directRows = (item.i || []).map(([ingredient, perBatch]) =>
          '<div><span>' + esc(names[ingredient] || ingredient) + '</span><b>' + fmt(perBatch * calc.batches) + '</b></div>'
        ).join("");
        const rows = calc.rows.map(([name,value,key,origins]) => {
          const explanations = (origins || []).filter(origin => origin.quantity > 0)
            .map(origin => '<small class="raid-craft-origin">' + esc(origin.reason) + ' · ' + fmt(origin.quantity) + '</small>')
            .join("");
          return '<div class="raid-craft-material-row"><span>' + esc(name) + explanations + '</span><b>' + fmt(value) + '</b></div>';
        }).join("");
        const gunpowderNeeded = item.s === "gunpowder" ? calc.produced : calc.gunpowder;
        const flags = [
          item.steam ? "Requiere desbloqueo de contenido especial." : "",
          item.u ? "Requiere tener desbloqueado: " + (names[item.u] || item.u) + "." : ""
        ].filter(Boolean).join(" ");
        const iconUrl = 'https://raw.githubusercontent.com/LehaSex/rust-game-icons/main/webp/' + encodeURIComponent(item.c) + '/' + encodeURIComponent(item.s) + '.webp';
        result.innerHTML =
          '<div class="raid-craft-summary"><div class="raid-craft-item-heading"><img class="raid-craft-item-image" src="' + iconUrl + '" alt="' + esc(item.n) + '" loading="lazy" onerror="this.hidden=true"><div class="raid-craft-item-copy"><span class="raid-item-group">' + esc(categoryName.toUpperCase()) + ' · RECETA DE FABRICACIÓN</span><h3>' + esc(item.n) + '</h3><p>' +
          esc(item.n !== item.en ? item.en + " · " : "") + esc(bench) + ' · ' + esc(blueprint) + (flags ? ' · ' + esc(flags) : '') +
          '</p></div></div>' + sulfurHeader + '</div>' +
          '<div class="raid-craft-section"><span class="raid-item-group">INGREDIENTES DIRECTOS DE LA RECETA</span><div class="raid-materials">' +
          (directRows || '<p class="raid-materials-empty">La receta no declara materiales.</p>') + '</div></div>' +
          '<div class="raid-craft-section"><span class="raid-item-group">MATERIALES TOTALES PARA FABRICARLO</span>' +
          (gunpowderNeeded > 0 ? '<p class="raid-craft-intermediate">Pólvora que debes producir: <b>' + fmt(gunpowderNeeded) + '</b> (ingrediente intermedio).</p>' : '') +
          '<div class="raid-materials">' + (rows || '<p class="raid-materials-empty">La receta no declara materiales.</p>') + '</div></div>' +
          '<p class="raid-craft-footnote">Solicitaste ' + fmt(requested) + ' · Fabricación necesaria: ' + fmt(calc.batches) +
          ' lote(s) · Producción real: ' + fmt(calc.produced) + ' unidad(es). La primera lista muestra los ingredientes que pide la receta; la segunda desglosa los materiales que necesitas reunir o fabricar, redondeando cada receta a lotes completos. El carbón muestra el método manual y, cuando ahorra carbón, la alternativa de mesa de mezclas.</p>';
      }

      category.addEventListener("change", populate);
      search.addEventListener("input", populate);
      select.addEventListener("change", render);
      amount.addEventListener("input", render);
      populate();
    })
    .catch(error => {
      result.innerHTML = '<p class="raid-materials-empty">' + esc(error.message) + ' Revisa la conexión o vuelve a cargar la página.</p>';
    });
})();