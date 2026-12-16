// Mintsoft return reason IDs are client configuration, so match the names as well.
export function inspectedReturnItems(items, expectedSkus) {
  if (!Array.isArray(items) || !items.length) throw new Error("Mintsoft has no inspected return items");
  const expected = new Map(expectedSkus.map(item => [item.sku.toUpperCase(), item.quantity]));
  const totals = new Map();
  for (const item of items) {
    const sku = String(item.SKU ?? "").toUpperCase();
    const quantity = Number(item.Quantity);
    if (!expected.has(sku) || !Number.isSafeInteger(quantity) || quantity < 1)
      throw new Error("Mintsoft return item has an unknown SKU or invalid quantity");
    const reason = String(item.ReturnReasonName ?? "").trim().toUpperCase();
    const reasonId = Number(item.ReturnReasonId);
    const disposition = reason === "RETURN-ITEM" && reasonId === 1 ? "passed" :
      reason === "DAMAGED-ITEM - QUARANTINE" && reasonId === 2 ? "quarantined" : null;
    if (!disposition) throw new Error(`Mintsoft return item ${sku} has no recognised inspection decision`);
    const key = `${sku}:${disposition}`;
    totals.set(key, (totals.get(key) ?? 0) + quantity);
    const received = (totals.get(`${sku}:passed`) ?? 0) + (totals.get(`${sku}:quarantined`) ?? 0);
    if (received > expected.get(sku)) throw new Error(`Mintsoft received more ${sku} than the original order contained`);
  }
  return [...totals].map(([key, quantity]) => {
    const [sku, disposition] = key.split(":");
    return { sku, quantity, disposition };
  });
}
