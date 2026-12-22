// Activate the eight reviewed bra drafts and immediately mirror Mintsoft stock.
// Dry run by default. Requires owner-only Supabase and Mintsoft environment files.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { assertActiveSkusCovered, parseMintsoftStockLevels } from "../lib/mintsoft-stock.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const products = JSON.parse(readFileSync(resolve(root, "data/new-bras-2026-12.json"), "utf8")).products;
const args = process.argv.slice(2);
let apply = false;
const envFiles = [];
for (let index = 0; index < args.length; index++) {
  if (args[index] === "--apply") apply = true;
  else if (args[index] === "--env-file") {
    const path = args[++index];
    if (!path || path.startsWith("--")) throw new Error("Pass a path after --env-file");
    envFiles.push(path);
  } else throw new Error("Usage: node scripts/publish-new-bras.mjs --env-file path [--env-file path] [--apply]");
}
for (const path of envFiles) {
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at < 1) throw new Error("Invalid environment file line");
    process.env[line.slice(0, at)] = line.slice(at + 1);
  }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const apiKey = process.env.MINTSOFT_API_KEY;
const clientId = Number(process.env.MINTSOFT_CLIENT_ID);
const warehouseId = Number(process.env.MINTSOFT_WAREHOUSE_ID);
if (!url || !secret || !apiKey || clientId !== 51 || warehouseId !== 5) {
  throw new Error("Production Supabase and Mintsoft client 51 / warehouse 5 are required");
}
if (products.length !== 8 || products.flatMap((product) => product.variants).length !== 24) {
  throw new Error("Expected eight approved listings and 24 variants");
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const checked = (result, label) => {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
};
const params = new URLSearchParams({ WarehouseId: String(warehouseId), ClientId: String(clientId), Breakdown: "false" });
const response = await fetch(`https://api.mintsoft.co.uk/api/Product/StockLevels?${params}`, {
  headers: { "ms-apikey": apiKey, Accept: "application/json", "User-Agent": "IgnyteBraPublish/1.0" },
  signal: AbortSignal.timeout(20000),
});
if (!response.ok) throw new Error(`Mintsoft stock request failed: HTTP ${response.status}`);
const levels = parseMintsoftStockLevels(await response.json(), warehouseId, clientId);
const slugs = products.map((product) => product.slug);
const drafts = checked(await db.from("products")
  .select("id,slug,name,category,color,status,image_path,product_variants(sku,size,price_cents,active)")
  .in("slug", slugs), "Load new product drafts");
if (drafts.length !== 8) throw new Error(`Expected eight draft records, found ${drafts.length}`);
for (const source of products) {
  const draft = drafts.find((row) => row.slug === source.slug);
  if (!draft || draft.status !== "draft" || draft.name !== source.name ||
      draft.category !== source.category || draft.color !== source.color ||
      draft.image_path !== source.image_path || draft.product_variants.length !== 3) {
    throw new Error(`Draft identity or status mismatch: ${source.slug}`);
  }
  for (const variant of source.variants) {
    const stored = draft.product_variants.find((row) => row.sku === variant.sku);
    if (!stored || stored.size !== variant.size || stored.price_cents !== 8000 || !stored.active ||
        !levels.has(variant.sku)) throw new Error(`Draft or Mintsoft SKU mismatch: ${variant.sku}`);
  }
}
const current = checked(await db.from("product_variants")
  .select("sku,products!inner(status)").eq("active", true).eq("products.status", "active"), "Load active website SKUs");
const newVariants = products.flatMap((product) => product.variants);
assertActiveSkusCovered([...current, ...newVariants], levels);
for (const source of products) {
  const media = [source.image_path, ...source.gallery.map((entry) => entry.image)];
  for (const path of media) {
    const image = await fetch(`https://ignyteactive.com${path}`, { method: "HEAD", signal: AbortSignal.timeout(10000) });
    if (!image.ok || !image.headers.get("content-type")?.startsWith("image/jpeg")) {
      throw new Error(`Deployed image unavailable: ${path}`);
    }
  }
}
console.log(`Preflight passed: 8 drafts, 24 A$80 SKUs, 53 deployed images, ${current.length} existing active SKUs covered by Mintsoft`);
if (!apply) {
  console.log("Read-only dry run. Pass --apply to activate all eight listings and mirror Mintsoft stock.");
  process.exit(0);
}
const ids = drafts.map((draft) => draft.id);
const changed = checked(await db.from("products").update({ status: "active" })
  .in("id", ids).eq("status", "draft").select("id"), "Activate eight listings");
if (changed.length !== 8) throw new Error(`Only ${changed.length} of eight drafts activated; inspect catalogue immediately`);
const snapshot = [...levels].map(([sku, level]) => ({ sku, level }));
const updated = checked(await db.rpc("apply_mintsoft_stock_snapshot", {
  p_warehouse_id: warehouseId, p_levels: snapshot,
}), "Mirror Mintsoft stock");
if (updated !== current.length + newVariants.length) {
  throw new Error(`Stock snapshot updated ${updated} variants; expected ${current.length + newVariants.length}`);
}
const published = checked(await db.from("products").select("id,status").in("id", ids), "Verify publication");
if (published.length !== 8 || published.some((product) => product.status !== "active")) {
  throw new Error("Publication verification failed");
}
console.log(`Published eight colourways and synced ${updated} active website variants from Mintsoft`);
