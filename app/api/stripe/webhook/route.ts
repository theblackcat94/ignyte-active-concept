import { NextResponse } from "next/server";
import Stripe from "stripe";
import { adminDb } from "@/lib/commerce";
import { queuePaymentConfirmedEmails } from "@/lib/order-email-outbox";
import { paymentSiteMatchesEnvironment, selectedPaymentEnvironment, selectedPaymentProvider } from "@/lib/payment-provider";
import { sendMetaConversion } from "@/lib/meta-conversions";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const key = process.env.STRIPE_SECRET_KEY;
  const signature = request.headers.get("stripe-signature");
  const environment = selectedPaymentEnvironment();
  if (selectedPaymentProvider() !== "stripe" || !paymentSiteMatchesEnvironment(environment) || !secret || !key || !signature) {
    return NextResponse.json({ error: "Webhook unavailable" }, { status: 400 });
  }
  let event: Stripe.Event;
  try {
    event = new Stripe(key).webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.expired" &&
      event.type !== "checkout.session.async_payment_succeeded" &&
      event.type !== "checkout.session.async_payment_failed") {
    return NextResponse.json({ received: true });
  }
  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.metadata?.order_id;
  if (!orderId) return NextResponse.json({ received: true });
  const db = adminDb();
  const { data: order, error } = await db.from("orders").select("id,subtotal_cents,discount_cents,shipping_cents,total_cents,status,stock_reserved,stripe_session_id,shipping_details")
    .eq("id", orderId).single();
  if (error || !order) {
    return NextResponse.json({ error: "Unknown checkout session" }, { status: 400 });
  }
  if (order.stripe_session_id && order.stripe_session_id !== session.id) return NextResponse.json({ received: true });
  const details = order.shipping_details as { test_order_cleaned_up?: boolean } | null;
  if (environment === "sandbox" && order.status === "cancelled" && details?.test_order_cleaned_up === true &&
      order.stripe_session_id === session.id) {
    // Stripe can retry a paid test event after the operator has returned its
    // reserved stock. Acknowledge this already handled sandbox order.
    return NextResponse.json({ received: true });
  }
  if (event.type === "checkout.session.completed" && session.payment_status !== "paid") {
    // Redirect methods can finish Checkout before their payment settles.
    // Keep the order awaiting payment until async_payment_succeeded arrives.
    return NextResponse.json({ received: true });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    // Older open sessions collected shipping in Stripe; new sessions use the
    // Australian delivery address validated and saved by our checkout.
    const shippingDetails = session.collected_information?.shipping_details;
    const originalDetails = order.shipping_details as { name?: string; phone?: string; meta_purchase_sent_at?: string; address?: {
      line1?: string; line2?: string; city?: string; state?: string; postal_code?: string; country?: string;
    } } | null;
    const address = shippingDetails?.address ?? originalDetails?.address;
    const name = shippingDetails?.name ?? originalDetails?.name;
    const shippingCents = session.total_details?.amount_shipping;
    const discountCents = session.total_details?.amount_discount ?? 0;
    if (session.metadata?.payment_environment !== environment || session.payment_status !== "paid" || session.currency !== "aud" ||
        typeof session.amount_subtotal !== "number" || session.amount_subtotal !== order.subtotal_cents ||
        discountCents !== order.discount_cents || typeof shippingCents !== "number" || shippingCents !== order.shipping_cents ||
        typeof session.amount_total !== "number" || session.amount_total !== order.total_cents ||
        !name || address?.country !== "AU" || !address.line1 || !address.city || !address.state ||
        !/^\d{4}$/.test(address.postal_code ?? "")) {
      return NextResponse.json({ error: "Payment amount or status mismatch" }, { status: 400 });
    }
    const verifiedShipping = {
      name,
      phone: session.customer_details?.phone ?? originalDetails?.phone ?? "",
      address: {
        line1: address.line1, line2: address.line2 ?? "",
        city: address.city, state: address.state,
        postal_code: address.postal_code, country: "AU",
      },
      ...(environment === "sandbox" ? { test_order: true } : {}),
    };
    // Some older sandbox sessions completed after their test reservation was
    // released. Re-reserve only a marked sandbox order after verifying Stripe's
    // paid session, amounts and delivery address above. Live orders never take
    // this recovery path.
    if (environment === "sandbox" && order.status === "awaiting_payment" &&
        !order.stock_reserved && (order.shipping_details as { test_order?: boolean } | null)?.test_order === true) {
      const { error: reserveError } = await db.rpc("prepare_stripe_order", { p_order_id: orderId });
      if (reserveError) {
        console.error("Stripe sandbox reservation recovery failed", orderId, reserveError.code);
        return NextResponse.json({ error: "Test order reservation failed" }, { status: 500 });
      }
    }
    const { error: completeError } = await db.rpc("complete_order", {
      p_order_id: orderId,
      p_session_id: session.id,
      p_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : null,
      p_customer_email: session.customer_details?.email ?? null,
      p_shipping_cents: shippingCents,
      p_total_cents: session.amount_total,
      p_shipping_details: verifiedShipping,
    });
    if (completeError) {
      console.error("Stripe order completion failed", orderId, completeError.code);
      return NextResponse.json({ error: "Order update failed" }, { status: 500 });
    }
    try { await queuePaymentConfirmedEmails(orderId); }
    catch (emailError) { console.error("Could not queue paid order emails", emailError instanceof Error ? emailError.message : "Unknown error"); }
    if (environment === "production" && session.metadata?.meta_user_agent && session.metadata.meta_tracking_opt_out !== "1" && !originalDetails?.meta_purchase_sent_at) {
      try {
        const metaResult = await sendMetaConversion({ eventName: "Purchase", eventId: orderId,
          path: "/checkout/stripe-success/", userAgent: session.metadata.meta_user_agent,
          email: session.customer_details?.email, data: { value: session.amount_total / 100, currency: "AUD", order_id: orderId } });
        if (metaResult === "sent") {
          const { error: markerError } = await db.from("orders").update({ shipping_details: {
            ...verifiedShipping, meta_purchase_sent_at: new Date().toISOString(),
          } }).eq("id", orderId).eq("status", "paid");
          if (markerError) throw new Error("Could not record Meta purchase delivery");
        }
      } catch (metaError) {
        console.error("Meta paid order event failed", orderId, metaError instanceof Error ? metaError.message : "Unknown error");
        return NextResponse.json({ error: "Meta event delivery failed" }, { status: 500 });
      }
    }
  } else {
    const { error: releaseError } = await db.rpc("release_order", { p_order_id: orderId });
    if (releaseError) return NextResponse.json({ error: "Stock release failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
