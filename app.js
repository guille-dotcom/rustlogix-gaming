const toggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
toggle.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
});
nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  nav.classList.remove("open");
  toggle.setAttribute("aria-expanded", "false");
}));


/* ============================================================
   RUSTLOGIX — NOTICIAS EN VIVO
   Fuentes: Google Noticias (búsquedas RSS)
   ============================================================ */
const newsGrid = document.querySelector("#news-grid");
const newsStatus = document.querySelector("#news-status");
const refreshNews = document.querySelector("#refresh-news");

const newsFeeds = [
  { name: "RUST", query: "Rust video game Facepunch", label: "SUPERVIVENCIA", image: "image-rust" },
  { name: "LEAGUE OF LEGENDS", query: "League of Legends Riot Games esports", label: "COMPETITIVO", image: "image-lol" },
  { name: "GAMING", query: "videojuegos gaming esports", label: "GAMING", image: "image-setup" }
];

function cleanNewsText(value) {
  const node = document.createElement("div");
  node.innerHTML = value || "";
  return (node.textContent || "").replace(/\s+/g, " ").trim();
}

function formatNewsDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "FECHA NO DISPONIBLE";
  return new Intl.DateTimeFormat("es-CL", {
    day: "2-digit", month: "short", year: "numeric"
  }).format(date).toUpperCase();
}

function renderNews(items) {
  if (!items.length) {
    newsGrid.innerHTML = '<article class="feature-card"><div class="card-body"><div class="card-meta">SIN RESULTADOS</div><h3>No encontramos noticias ahora.</h3><p>Prueba a actualizar en unos minutos.</p></div></article>';
    return;
  }

  newsGrid.innerHTML = items.map(item => {
    const title = cleanNewsText(item.title);
    const description = cleanNewsText(item.description).slice(0, 180);
    const safeLink = /^https?:\/\//i.test(item.link || "") ? item.link : "#";
    return `
      <article class="feature-card live-news-card">
        <div class="card-image ${item.image}"><span class="tag">${item.label}</span></div>
        <div class="card-body">
          <div class="card-meta">${item.source} <span>•</span> ${formatNewsDate(item.pubDate)}</div>
          <h3>${title}</h3>
          <p>${description || "Lee la publicación original para conocer todos los detalles."}</p>
          <a class="read-link" href="${safeLink}" target="_blank" rel="noopener noreferrer">Leer noticia <span>↗</span></a>
        </div>
      </article>`;
  }).join("");
}

async function loadNews() {
  if (!newsGrid || !newsStatus || !refreshNews) return;
  newsStatus.textContent = "ACTUALIZANDO…";
  refreshNews.disabled = true;

  try {
    const results = await Promise.allSettled(newsFeeds.map(async feed => {
      const rssUrl = "https://news.google.com/rss/search?q=" +
        encodeURIComponent(feed.query) + "&hl=es-419&gl=CL&ceid=CL:es-419";
      const apiUrl = "https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(rssUrl);
      const response = await fetch(apiUrl, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      if (data.status !== "ok" || !Array.isArray(data.items)) {
        throw new Error(data.message || "Fuente RSS no disponible");
      }
      return data.items.slice(0, 4).map(item => ({
        ...item,
        source: feed.name,
        label: feed.label,
        image: feed.image
      }));
    }));

    const successful = results
      .filter(result => result.status === "fulfilled")
      .flatMap(result => result.value);

    const allItems = successful
      .filter(item => item.title && item.link)
      .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate))
      .slice(0, 9);

    renderNews(allItems);
    if (allItems.length) {
      newsStatus.textContent = "ÚLTIMAS NOTICIAS · ACTUALIZADO " +
        new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit" }).format(new Date());
    } else {
      newsStatus.textContent = "FUENTES SIN RESPUESTA · INTENTA ACTUALIZAR";
    }
  } catch (error) {
    newsStatus.textContent = "NO SE PUDO ACTUALIZAR";
    newsGrid.innerHTML = '<article class="feature-card"><div class="card-body"><div class="card-meta">FUENTE TEMPORALMENTE NO DISPONIBLE</div><h3>Las noticias no han podido cargarse.</h3><p>Prueba de nuevo en unos minutos.</p><a class="read-link" href="https://news.google.com/search?q=Rust%20videojuego&hl=es-419&gl=CL&ceid=CL:es-419" target="_blank" rel="noopener noreferrer">Ver noticias de Rust ↗</a></div></article>';
  } finally {
    refreshNews.disabled = false;
  }
}

if (refreshNews) refreshNews.addEventListener("click", loadNews);
if (newsGrid) {
  loadNews();
  window.setInterval(loadNews, 30 * 60 * 1000);
}
