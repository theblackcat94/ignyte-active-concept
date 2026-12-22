// Import the eight new bra colourways as unpublished drafts. Dry run by default.
// Publication is a separate step after media, stock, and checkout checks.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { parseMintsoftStockLevels } from "../lib/mintsoft-stock.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(resolve(root, "data/new-bras-2026-12.json"), "utf8"));
const args = process.argv.slice(2);
let apply = false;
const envFiles = [];
for (let index = 0; index < args.length; index++) {
  if (args[index] === "--apply") {
    apply = true;
  } else if (args[index] === "--env-file") {
    const path = args[++index];
    if (!path || path.startsWith("--")) throw new Error("Pass a path after --env-file");
    envFiles.push(path);
  } else {
    throw new Error("Usage: node scripts/import-new-bras.mjs [--env-file path ...] [--apply]");
  }
}
for (const path of envFiles) {
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at < 1) throw new Error("Invalid environment file line");
    process.env[line.slice(0, at)] = line.slice(at + 1);
  }
}

const products = manifest.products;
const variants = products.flatMap((product) => product.variants);
const skus = variants.map((variant) => variant.sku);
if (products.length !== 8 || variants.length !== 24 || new Set(skus).size !== 24 ||
    products.some((product) => product.category !== "sports-bras" ||
      product.variants.length !== 3 || product.variants.some((variant) => variant.price_cents !== 8000))) {
  throw new Error("New bra manifest must contain eight colourways and 24 unique A$80 SKUs");
}
for (const product of products) {
  for (const path of [product.image_path, ...product.gallery.map((entry) => entry.image)]) {
    if (!path.startsWith("/images/new-bras-2026-12/") ||
        !existsSync(resolve(root, "public", path.slice(1)))) {
      throw new Error(`Prepared image is missing: ${path}`);
    }
  }
}
const mediaCount = products.reduce((count, product) => count + 1 + product.gallery.length, 0);
if (mediaCount !== 53) throw new Error(`Expected 53 prepared images, found ${mediaCount}`);
console.log(`Validated ${products.length} draft listings, ${variants.length} exact SKUs, ${mediaCount} prepared images`);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const apiKey = process.env.MINTSOFT_API_KEY;
const clientId = Number(process.env.MINTSOFT_CLIENT_ID);
const warehouseId = Number(process.env.MINTSOFT_WAREHOUSE_ID);
if (!url || !secret || !apiKey) {
  const missing = [!url && "NEXT_PUBLIC_SUPABASE_URL", !secret && "SUPABASE_SECRET_KEY",
    !apiKey && "MINTSOFT_API_KEY"].filter(Boolean).join(", ");
  if (apply) throw new Error(`Missing required environment variables: ${missing}`);
  console.log(`Offline dry run only. Missing environment variable names: ${missing}`);
  process.exit(0);
}
if (clientId !== 51 || warehouseId !== 5) {
  throw new Error("Expected Mintsoft production client 51 and warehouse 5");
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const checked = (result, label) => {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
};
const params = new URLSearchParams({ WarehouseId: String(warehouseId), ClientId: String(clientId), Breakdown: "false" });
const response = await fetch(`https://api.mintsoft.co.uk/api/Product/StockLevels?${params}`, {
  headers: { "ms-apikey": apiKey, Accept: "application/json", "User-Agent": "IgnyteBraImport/1.0" },
  signal: AbortSignal.timeout(20000),
});
if (!response.ok) throw new Error(`Mintsoft stock request failed: HTTP ${response.status}`);
const levels = parseMintsoftStockLevels(await response.json(), warehouseId, clientId);
for (const sku of skus) {
  if (!levels.has(sku)) throw new Error(`Exact SKU missing from live Mintsoft stock: ${sku}`);
}
const existing = checked(await db.from("products").select("id,slug,name,category,color,status,product_variants(id,sku,size,price_cents,stock_on_hand,active)"), "Load existing catalogue");
const bySlug = new Map(existing.map((product) => [product.slug, product]));
const ownedSkus = new Map(existing.flatMap((product) => product.product_variants.map((variant) => [variant.sku, product.slug])));
for (const product of products) {
  const current = bySlug.get(product.slug);
  if (current && (current.name !== product.name || current.category !== product.category ||
      current.color !== product.color || current.status !== "draft")) {
    throw new Error(`Existing listing conflicts with new draft: ${product.slug}`);
  }
  if (current && current.product_variants.some((variant) => !product.variants.some((source) => source.sku === variant.sku))) {
    throw new Error(`Unexpected variant on ${product.slug}`);
  }
  for (const source of product.variants) {
    if (ownedSkus.has(source.sku) && ownedSkus.get(source.sku) !== product.slug) {
      throw new Error(`SKU ${source.sku} belongs to another listing`);
    }
    const stored = current?.product_variants.find((variant) => variant.sku === source.sku);
    if (stored && (stored.size !== source.size || stored.price_cents !== source.price_cents)) {
      throw new Error(`Existing variant differs from source: ${source.sku}`);
    }
  }
  console.log(`${current ? "VERIFY" : "CREATE"} draft ${product.slug}: ${product.variants.map((variant) => `${variant.size} ${variant.sku} (${levels.get(variant.sku)})`).join(", ")}`);
}
if (!apply) {
  console.log("Live preflight only. Pass --apply to create unpublished drafts.");
  process.exit(0);
}

for (const source of products) {
  const current = bySlug.get(source.slug);
  let id = current?.id;
  if (!id) {
    id = checked(await db.from("products").insert({
      slug: source.slug, name: source.name, category: source.category, color: source.color,
      description: source.description, image_path: source.image_path, gallery: source.gallery,
      pdp_content: source.pdp_content, status: "draft",
    }).select("id").single(), `Create ${source.slug}`).id;
  }
  for (const variant of source.variants) {
    if (current?.product_variants.some((stored) => stored.sku === variant.sku)) continue;
    checked(await db.from("product_variants").insert({
      product_id: id, sku: variant.sku, size: variant.size,
      price_cents: variant.price_cents, stock_on_hand: levels.get(variant.sku), active: true,
    }), `Create ${variant.sku}`);
  }
}
console.log("Draft import complete. No listing was published. Refresh Mintsoft stock before activation.");
