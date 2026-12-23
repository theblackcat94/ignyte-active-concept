// Set the three published Aero colourways to the approved High support level.
// Dry run by default. Preserve every other PDP field and all variant data.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(resolve(root, "data/new-bras-2026-12.json"), "utf8"));
const expected = manifest.products.filter((product) => product.name === "Aero Sports Bra");
if (expected.length !== 3 || expected.some((product) => product.pdp_content.support_level !== "High")) {
  throw new Error("Expected three Aero colourways with approved High support");
}
const args = process.argv.slice(2);
let apply = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--apply") apply = true;
  else if (args[i] === "--env-file") {
    const path = args[++i];
    if (!path || path.startsWith("--")) throw new Error("--env-file needs a path");
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const at = line.indexOf("=");
      if (at < 1) throw new Error("Invalid environment file line");
      process.env[line.slice(0, at)] = line.slice(at + 1);
    }
  } else throw new Error("Usage: node scripts/set-aero-support.mjs --env-file path [--apply]");
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error("Production Supabase environment is required");
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const checked = (result, label) => {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
};
const rows = checked(await db.from("products")
  .select("id,slug,name,color,status,image_path,pdp_content,product_variants(sku,size,price_cents,active)")
  .in("slug", expected.map((product) => product.slug)), "Load Aero listings");
if (rows.length !== 3) throw new Error(`Expected three Aero listings; found ${rows.length}`);
for (const source of expected) {
  const row = rows.find((item) => item.slug === source.slug);
  if (!row || row.name !== source.name || row.color !== source.color || row.status !== "active" ||
      row.image_path !== source.image_path || row.product_variants.length !== 3 ||
      !row.pdp_content || ![undefined, null, "", "High"].includes(row.pdp_content.support_level)) {
    throw new Error(`Unexpected published listing: ${source.slug}`);
  }
  for (const variant of source.variants) {
    const live = row.product_variants.find((item) => item.sku === variant.sku);
    if (!live || live.size !== variant.size || live.price_cents !== 8000 || !live.active) {
      throw new Error(`Unexpected variant: ${variant.sku}`);
    }
  }
  console.log(`${row.slug}: ${row.pdp_content.support_level ?? "missing"} -> High`);
}
if (!apply) {
  console.log("Read-only preflight. Pass --apply to update the three Aero listings.");
  process.exit(0);
}
for (const row of rows) {
  if (row.pdp_content.support_level === "High") continue;
  const content = { ...row.pdp_content, support_level: "High" };
  const updated = checked(await db.from("products")
    .update({ pdp_content: content }).eq("id", row.id).eq("status", "active")
    .select("id,pdp_content"), `Update ${row.slug}`);
  if (updated.length !== 1 || updated[0].pdp_content.support_level !== "High") {
    throw new Error(`Support level verification failed: ${row.slug}`);
  }
}
const verified = checked(await db.from("products").select("slug,pdp_content")
  .in("slug", expected.map((product) => product.slug)), "Verify Aero support");
if (verified.length !== 3 || verified.some((row) => row.pdp_content?.support_level !== "High")) {
  throw new Error("Not all Aero support levels verified");
}
console.log("All three published Aero colourways now show High support.");
