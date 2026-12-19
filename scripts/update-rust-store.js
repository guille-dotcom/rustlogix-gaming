const fs = require("node:fs");

const API_URL = "https://itemshop.gg/api/v1/shop/rust";
const USER_AGENT = "RustLogix/1.0 (weekly Rust item store tracker)";

(async () => {
  const response = await fetch(API_URL, {
    headers: { "User-Agent": USER_AGENT, "Accept": "application/json" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Itemshop API HTTP " + response.status);
  const payload = await response.json();
  const shop = payload.data;
  if (!shop || !Array.isArray(shop.sections)) throw new Error("La API devolvió una tienda sin secciones válidas.");
  const limitedSection = shop.sections.find(section =>
    !section.upcoming && /limited/i.test(section.title || "")
  );
  const sourceItems = limitedSection?.items || [];
  const items = sourceItems
    .filter(item => !item.soldOut && (String(item.type || "").toLowerCase() === "limited" || /limited/i.test(limitedSection?.title || "")))
    .map(item => ({
      id: String(item.id || ""),
      name: String(item.name || "Artículo de Rust"),
      image: item.images?.card || item.images?.render || "",
      price: Number.isFinite(Number(item.price?.amount)) ? Number(item.price.amount) : null,
      currency: item.price?.currency || "USD",
      url: item.sourceUrl || "https://store.steampowered.com/itemstore/252490/browse/?filter=Limited"
    }))
    .filter(item => item.name && /^https:\/\//i.test(item.image || "") || item.name);
  if (!items.length && !shop.stale) throw new Error("La tienda respondió sin artículos Limited; se conserva el último dato publicado.");
  const output = {
    updatedAt: shop.updatedAt || new Date().toISOString(),
    shopDate: shop.shopDate || null,
    endsAt: limitedSection?.endsAt || null,
    stale: Boolean(shop.stale),
    items
  };
  fs.writeFileSync("rust-store.json", JSON.stringify(output, null, 2) + "\n");
  console.log("Tienda Rust: " + items.length + " artículos Limited; rotación termina: " + (output.endsAt || "sin fecha"));
})().catch(error => {
  console.error("No se pudo actualizar la tienda semanal de Rust:", error);
  process.exitCode = 1;
});
