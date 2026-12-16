// Isolated client-30 return inspection. A new expected return is opt-in and idempotent.
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { inspectedReturnItems } from "../lib/mintsoft-return-inspection.mjs";
import { mintsoftOrderId as parseMintsoftOrderId } from "../lib/mintsoft-order.mjs";

nextEnv.loadEnvConfig(process.cwd());
const args = process.argv.slice(2);
const orderId = args[1];
const createExpected = args.includes("--create-expected");
if (args[0] !== "--order" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(orderId ?? "") ||
    (args.length !== 2 && !(args.length === 3 && args[2] === "--create-expected"))) {
  throw new Error("Usage: node scripts/check-mintsoft-return.mjs --order <website-order-uuid> [--create-expected]");
}
const { MINTSOFT_TEST_API_KEY: apiKey, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret } = process.env;
if (!apiKey || !url || !secret || Number(process.env.MINTSOFT_CLIENT_ID) !== 30 ||
    Number(process.env.MINTSOFT_WAREHOUSE_ID) !== 5 || process.env.MINTSOFT_API_KEY ||
    process.env.NEXT_PUBLIC_SITE_URL !== "https://dev.ignyteactive.com") {
  throw new Error("This command requires staging, isolated Mintsoft client 30, and its separate test key");
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: order, error: orderError } = await db.from("orders")
  .select("id,status,mintsoft_order_id,eway_environment,stripe_session_id,shipping_details")
  .eq("id", orderId).maybeSingle();
if (orderError || !order) throw new Error("Website order not found");
if (createExpected && (order.eway_environment !== "sandbox" || !order.stripe_session_id ||
    !order.mintsoft_order_id || !["paid", "dispatched", "delivered"].includes(order.status) ||
    order.shipping_details?.test_order !== true))
  throw new Error("Only an active, marked sandbox order may receive a new expected return");
const { data: originalItems, error: itemsError } = await db.from("order_items")
  .select("sku,quantity").eq("order_id", orderId);
if (itemsError || !originalItems?.length) throw new Error("Original order items unavailable");

async function mintsoft(path, method = "GET") {
  const response = await fetch(`https://api.mintsoft.co.uk${path}`, {
    method, headers: { "ms-apikey": apiKey, Accept: "application/json", "User-Agent": "IgnyteReturnCheck/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.Success === false) throw new Error(`Mintsoft return API ${method} failed: HTTP ${response.status}`);
  return body;
}
const mintsoftOrderId = parseMintsoftOrderId(await mintsoft(`/api/Order/GetOrderId?OrderNumber=${encodeURIComponent(orderId)}`));
if (!Number.isSafeInteger(mintsoftOrderId) || mintsoftOrderId < 1) throw new Error("Invalid Mintsoft order ID");
if (createExpected && Number(order.mintsoft_order_id) !== mintsoftOrderId)
  throw new Error("Website and Mintsoft order IDs differ");
const list = await mintsoft("/api/Return/List?ClientId=30&Page=1&PageSize=1000");
if (!Array.isArray(list)) throw new Error("Unexpected Mintsoft return list");
let matches = list.filter(row => Number(row.ClientId) === 30 && Number(row.OrderId) === mintsoftOrderId);
if (matches.length > 1) throw new Error("Multiple Mintsoft returns for this order need manual review");
if (!matches.length && createExpected) {
  const reference = `IGNYTE-TEST-RETURN-${orderId}`;
  const path = `/api/Return/CreateReturn/${mintsoftOrderId}?WarehouseId=5&Reference=${encodeURIComponent(reference)}`;
  const created = await mintsoft(path, "POST");
  if (created?.Success !== true || !Number.isSafeInteger(Number(created.ID)) || Number(created.ID) < 1)
    throw new Error("Mintsoft did not confirm expected return creation; inspect its list before retrying");
  matches = [{ ID: created.ID, OrderId: mintsoftOrderId, ClientId: 30 }];
  console.info(`Created isolated expected return ${created.ID} for order ${orderId}`);
}
if (!matches.length) {
  console.info(`No Mintsoft return for ${orderId}. Pass --create-expected to register one in client 30.`);
  process.exit(0);
}
const returnId = Number(matches[0].ID);
const rows = await mintsoft(`/api/Return/${returnId}/Items`);
const expectedSkus = originalItems.map(item => ({ sku: item.sku, quantity: item.quantity }));
if (!Array.isArray(rows) || rows.length === 0) {
  console.info(`Mintsoft return ${returnId} is expected; no inspected items yet. No replacement is eligible.`);
  process.exit(0);
}
const inspected = inspectedReturnItems(rows, expectedSkus);
console.info(JSON.stringify({ orderId, returnId, inspected, replacementEligible: inspected.some(item => item.disposition === "passed") }));
console.info("Read-only inspection result. No website status or replacement order was changed.");
