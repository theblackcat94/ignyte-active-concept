import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDb, verifiedStaff } from "@/lib/commerce";
import { productInput } from "@/lib/admin-validation";

export const runtime = "nodejs";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!await verifiedStaff(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid product" }, { status: 400 });
  const body = await request.json().catch(() => null);
  const parsed = productInput.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: `${issue.path.join(".") || "Product"}: ${issue.message}` }, { status: 400 });
  }
  const { variants, pdp_content, ...product } = parsed.data;
  if (product.status === "active" && !variants.some(variant => variant.active && variant.price_cents > 0)) {
    return NextResponse.json({ error: "An active product needs an active, priced variant." }, { status: 400 });
  }
  // The form sends its full variant list for validation, but only variants the
  // editor changed should be written. Background Mintsoft stock sync advances
  // stock_revision; rewriting untouched rows rejects otherwise valid copy edits.
  const changedRaw = body && typeof body === "object" ? (body as Record<string, unknown>).changed_variant_ids : undefined;
  const changedParsed = changedRaw === undefined ? null : z.array(z.string().uuid()).safeParse(changedRaw);
  if (changedParsed && !changedParsed.success) {
    return NextResponse.json({ error: "Invalid changed variant list." }, { status: 400 });
  }
  const changedIds = changedParsed ? new Set(changedParsed.data) : null;
  if (changedIds && [...changedIds].some(variantId => !variants.some(variant => variant.id === variantId))) {
    return NextResponse.json({ error: "Reload the product before saving size changes." }, { status: 400 });
  }
  const db = adminDb();
  const { error } = await db.rpc("save_product", {
    p_product_id: id,
    p_product: product,
    p_variants: variants.filter(variant => !variant.id || !changedIds || changedIds.has(variant.id))
      .map(({ id: variantId, sku, size, price_cents, sale_price_cents, stock_on_hand, stock_revision, active }) =>
      ({ id: variantId, sku, size, price_cents, sale_price_cents, stock_on_hand, stock_revision, active })),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const { error: contentError } = await db.from("products").update({ pdp_content }).eq("id", id);
  return contentError ? NextResponse.json({ error: "Product saved, but PDP content could not be saved. Apply the product content migration." }, { status: 500 })
    : NextResponse.json({ ok: true });
}
