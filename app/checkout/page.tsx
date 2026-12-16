"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { money } from "@/lib/catalog";
import { browserDb, commerceConfigured } from "@/lib/commerce";
import { useStore } from "@/components/store-provider";
import { track } from "@/lib/analytics-client";
import { trackMetaEvent } from "@/lib/meta-pixel";
import FreeShippingProgress from "@/components/free-shipping-progress";
import PurchaseReassurance from "@/components/purchase-reassurance";
import AddressAutocomplete from "@/components/address-autocomplete";
import { loadEwayModal, openEwayModal } from "@/lib/eway-modal";
import "./checkout.css";

type Shipping = { name: string; phone: string; line1: string; line2: string; city: string; state: string; postal_code: string; country: "AU" };
const emptyShipping: Shipping = { name: "", phone: "", line1: "", line2: "", city: "", state: "", postal_code: "", country: "AU" };
const states = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];

export default function CheckoutPage() {
  const router = useRouter();
  const { bag, products, clearBag, setBagDiscount } = useStore();
  const metaCheckoutTracked = useRef(false);
  const [shipping, setShipping] = useState<Shipping>(emptyShipping);
  const [email, setEmail] = useState("");
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);
  const [newsletterWarning, setNewsletterWarning] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [guestOrder, setGuestOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState("");
  const [orderReference, setOrderReference] = useState("");
  const [step, setStep] = useState<"delivery" | "payment">("delivery");
  const [amountDueCents, setAmountDueCents] = useState<number | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discountCents: number; subtotalCents: number } | null>(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [payment, setPayment] = useState<{ provider: "eway" | "stripe" | "manual"; environment: "sandbox" | "production" | "none"; available: boolean } | null>(null);
  const [shippingQuote, setShippingQuote] = useState<{ state: string; subtotalCents: number; amount: number | null } | null>(null);
  const request = useRef<{ id: string; fingerprint: string } | null>(null);
  const previousView = useRef<string | null>(null);
  const onAddressSelect = useCallback((address: Pick<Shipping, "line1" | "line2" | "city" | "state" | "postal_code">) => {
    setShipping(current => ({ ...current, ...address }));
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("ignyte_checkout_request") || "null");
      if (saved && typeof saved.id === "string" && typeof saved.fingerprint === "string" &&
          /^[0-9a-f-]{36}$/i.test(saved.id)) request.current = saved;
    } catch { sessionStorage.removeItem("ignyte_checkout_request"); }
  }, []);

  useEffect(() => {
    const view = orderId ? "confirmation" : step;
    if (previousView.current !== null && previousView.current !== view) window.scrollTo(0, 0);
    previousView.current = view;
  }, [step, orderId]);

  useEffect(() => {
    if (!commerceConfigured) return;
    track("checkout_started", "/checkout/");
    void browserDb().auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? "");
      setSignedIn(Boolean(data.user?.email));
    });
  }, []);

  useEffect(() => {
    void fetch("/api/payment/status", { cache: "no-store" })
      .then(response => response.json())
      .then(result => setPayment(result))
      .catch(() => setPayment({ provider: "manual", environment: "none", available: false }));
  }, []);

  const ewayMode = payment?.available ? payment.environment : "none";

  const lines = bag.map(item => {
    const product = products.find(p => p.slug === item.slug);
    const variant = product?.variants?.find(v => v.size === item.size);
    return { ...item, product, variant };
  });
  const valid = lines.length > 0 && lines.every(item => item.variant?.id && item.variant.stock >= item.quantity && item.quantity <= 20);
  const subtotal = lines.reduce((sum, item) => sum + (item.variant?.price ?? item.product?.price ?? 0) * item.quantity, 0);

  useEffect(() => {
    if (!valid || metaCheckoutTracked.current) return;
    metaCheckoutTracked.current = true;
    trackMetaEvent("InitiateCheckout", "/checkout/", { content_ids: lines.map(item => item.slug), content_type: "product", value: subtotal, currency: "AUD", num_items: lines.reduce((sum, item) => sum + item.quantity, 0) });
  }, [valid, lines, subtotal]);

  const subtotalCents = Math.round(subtotal * 100);
  const appliedCoupon = coupon?.subtotalCents === subtotalCents ? coupon : null;
  const shippingBasisCents = subtotalCents - (appliedCoupon?.discountCents ?? 0);
  useEffect(() => {
    setBagDiscount(appliedCoupon ? { subtotalCents, discountCents: appliedCoupon.discountCents } : null);
    return () => setBagDiscount(null);
  }, [appliedCoupon, subtotalCents, setBagDiscount]);
  const quotedShipping = shippingQuote?.state === shipping.state && shippingQuote.subtotalCents === shippingBasisCents ? shippingQuote.amount : null;

  useEffect(() => {
    if (!shipping.state || !commerceConfigured) return;
    let cancelled = false;
    void fetch("/api/shipping/quote", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: shipping.state, subtotalCents: shippingBasisCents }) })
      .then(response => response.json()).then(result => { if (!cancelled) setShippingQuote({ state: shipping.state, subtotalCents: shippingBasisCents, amount: result.configured ? result.shippingCents : null }); })
      .catch(() => { if (!cancelled) setShippingQuote({ state: shipping.state, subtotalCents: shippingBasisCents, amount: null }); });
    return () => { cancelled = true; };
  }, [shipping.state, shippingBasisCents]);

  async function applyCoupon() {
    setCoupon(null); setCouponMessage("");
    const response = await fetch("/api/coupons/quote", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: couponCode, subtotalCents, email }) });
    const result = await response.json();
    if (!response.ok) { setCouponMessage(result.error || "Code unavailable"); return; }
    setCoupon({ code: result.code, discountCents: result.discountCents, subtotalCents });
    setCouponMessage("Estimated discount applied. Final amount is checked when the order is placed.");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    if (!payment?.available || quotedShipping === null) {
      setError("Payment options are temporarily unavailable. Please try again shortly; no order has been placed.");
      return;
    }
    setStep("payment");
    setBusy(true);
    setError("");
    let savedOrderId = "";
    try {
      const { data: { session } } = await browserDb().auth.getSession();
      const items = lines.map(item => ({ variantId: item.variant!.id, quantity: item.quantity }));
      const fingerprint = JSON.stringify({ items, shipping, email, couponCode: appliedCoupon?.code });
      if (request.current?.fingerprint !== fingerprint) {
        request.current = { id: crypto.randomUUID(), fingerprint };
        sessionStorage.setItem("ignyte_checkout_request", JSON.stringify(request.current));
      }
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
      const response = await fetch("/api/checkout/manual", {
        method: "POST",
        headers,
        body: JSON.stringify({ requestId: request.current.id, shipping, items, email, couponCode: appliedCoupon?.code }),
      });
      const result = await response.json();
      if (!response.ok || !result.orderId) throw new Error(result.error || "Your order could not be placed.");
      savedOrderId = result.orderId;
      if (result.amountDueCents === null) throw new Error("Delivery could not be confirmed. Please contact support before retrying payment.");
      if (newsletterOptIn) {
        try {
          const signup = await fetch("/api/newsletter", { method: "POST", headers, body: JSON.stringify({ email, consent: true, website: "", source: "checkout", checkoutOrderId: result.orderId, consentWordingVersion: "checkout-journey-v1-2026-11-12" }) });
          if (!signup.ok) setNewsletterWarning("We could not add you to the newsletter. You can sign up in the footer.");
        } catch { setNewsletterWarning("We could not add you to the newsletter. You can sign up in the footer."); }
      }
      if (payment?.provider === "stripe" && payment.available && result.amountDueCents !== null) {
        const paymentResponse = await fetch("/api/stripe/start", {
          method: "POST", headers,
          body: JSON.stringify({ orderId: result.orderId }),
        });
        const paymentResult = await paymentResponse.json();
        if (!paymentResponse.ok || !paymentResult.url) throw new Error(paymentResult.error || "Payment could not be opened.");
        window.location.assign(paymentResult.url);
        return;
      }
      if (payment?.provider === "eway" && payment.available && result.amountDueCents !== null) {
        const paymentResponse = await fetch("/api/eway/start", {
          method: "POST", headers,
          body: JSON.stringify({ orderId: result.orderId }),
        });
        const payment = await paymentResponse.json();
        if (!paymentResponse.ok || !payment.url || !payment.accessCode) throw new Error(payment.error || "Payment could not be opened.");
        let modal;
        try { modal = await loadEwayModal(); }
        catch { window.location.assign(payment.url); return; }
        let outcome;
        try { outcome = await openEwayModal(modal, payment.url, payment.accessCode); }
        catch { window.location.assign(payment.url); return; }
        if (outcome !== "cancelled") {
          router.push(`/checkout/eway-return/?AccessCode=${encodeURIComponent(payment.accessCode)}`);
          return;
        }
        setError("Payment cancelled. Your bag is unchanged; you can try again when ready.");
        return;
      }
      setOrderId(result.orderId);
      setOrderReference(result.orderReference ?? result.orderId);
      setGuestOrder(Boolean(result.guest));
      setAmountDueCents(result.amountDueCents ?? null);
      clearBag();
    } catch (cause) {
      if (!savedOrderId) {
        request.current = null;
        sessionStorage.removeItem("ignyte_checkout_request");
      }
      setError(`${cause instanceof Error ? cause.message : "Your order could not be placed."}${savedOrderId ? ` Order ${savedOrderId} was saved; retrying will use the same order.` : ""}`);
    } finally { setBusy(false); }
  }

  if (orderId) return <div className="checkout-page section-wrap checkout-confirmation">
    <span className="eyebrow">CHECKOUT / PAYMENT</span><h1>PAYMENT PENDING<span>.</span></h1>
    <div className="checkout-panel"><h2>Order saved</h2><p>Order <strong>{orderReference || orderId}</strong> is ready for payment. {amountDueCents === null ? "Shipping is awaiting a final quote." : `Estimated total including delivery: ${money(amountDueCents / 100)}.`}</p>{newsletterWarning && <p role="status">{newsletterWarning}</p>}<div className="checkout-payment-notice"><strong>Card payment is being connected</strong><p>No card details are collected here and your order has not been charged. The Ignyte team will confirm the amount and payment method before fulfilment.</p></div>{guestOrder && <p>Stock for guest orders will be confirmed by the team.</p>}<Link className="button button-dark" href={guestOrder ? `/guest/orders/${orderId}` : `/account/orders/${orderId}`}>VIEW ORDER & PAYMENT STATUS ↗</Link></div>
  </div>;

  return <div className="checkout-page section-wrap">
    <div className="breadcrumb"><Link href="/">HOME</Link><span>/</span><span>CHECKOUT</span></div>
    <span className="eyebrow">IGNYTE / YOUR ORDER</span><h1>CHECKOUT<span>.</span></h1><div className="checkout-steps" aria-label="Checkout steps"><button type="button" className={step === "delivery" ? "active" : ""} aria-current={step === "delivery" ? "step" : undefined} onClick={() => setStep("delivery")}>01 DELIVERY</button><button type="button" className={step === "payment" ? "active" : ""} aria-current={step === "payment" ? "step" : undefined} disabled={step === "delivery"} onClick={() => setStep("payment")}>02 PAYMENT</button></div>
    {!commerceConfigured ? <div className="checkout-panel"><h2>Store setup in progress</h2><p>Order requests will open when the store database is connected.</p><Link className="text-link" href="/shop">CONTINUE SHOPPING ↗</Link></div>
      : !bag.length ? <div className="checkout-panel"><h2>Your bag is empty</h2><Link className="text-link" href="/shop">SHOP THE COLLECTION ↗</Link></div>
      : <div className="checkout-grid"><form id="order-request" className="checkout-form" onSubmit={submit}>
        {step === "delivery" ? <><h2>Australian delivery</h2><p>Guest checkout is available. Free shipping on AU orders of $100 or more; otherwise $15. <Link href="/returns">Delivery &amp; returns ↗</Link></p>
        <div className="checkout-contact-head"><h3>YOUR CONTACT</h3></div>
        <div className="checkout-fields">
          <label className="wide">EMAIL ADDRESS<input required type="email" autoComplete="email" maxLength={254} value={email} readOnly={signedIn} onChange={event => setEmail(event.target.value)} /></label>
          <label className="wide checkout-newsletter"><input type="checkbox" checked={newsletterOptIn} onChange={event => setNewsletterOptIn(event.target.checked)} /><span className="checkout-newsletter-copy"><strong>Join the fire. Get the good stuff. 🔥</strong><small>New drops, exclusive offers &amp; shopping reminders. Unsubscribe anytime. See our <Link href="/privacy/">Privacy Policy</Link>.</small></span></label>
          <label className="wide">FULL NAME<input required autoComplete="name" maxLength={120} value={shipping.name} onChange={event => setShipping({ ...shipping, name: event.target.value })} /></label>
          <div className="checkout-address-head"><h3>DELIVERY ADDRESS</h3><p>Australia only. We’ll calculate shipping from your state and postcode.</p></div>
          <AddressAutocomplete onSelect={onAddressSelect} />
          <label>PHONE<input required type="tel" autoComplete="tel" minLength={8} maxLength={30} value={shipping.phone} onChange={event => setShipping({ ...shipping, phone: event.target.value })} /></label>
          <label className="wide">ADDRESS LINE 1<input required autoComplete="address-line1" maxLength={150} value={shipping.line1} onChange={event => setShipping({ ...shipping, line1: event.target.value })} /></label>
          <label className="wide">ADDRESS LINE 2<input autoComplete="address-line2" maxLength={150} value={shipping.line2} onChange={event => setShipping({ ...shipping, line2: event.target.value })} /></label>
          <label>SUBURB / CITY<input required autoComplete="address-level2" maxLength={100} value={shipping.city} onChange={event => setShipping({ ...shipping, city: event.target.value })} /></label>
          <label>STATE<select required autoComplete="address-level1" value={shipping.state} onChange={event => setShipping({ ...shipping, state: event.target.value })}><option value="">Select state</option>{states.map(state => <option key={state}>{state}</option>)}</select></label>
          <label>POSTCODE<input required inputMode="numeric" pattern="[0-9]{4}" autoComplete="postal-code" value={shipping.postal_code} onChange={event => setShipping({ ...shipping, postal_code: event.target.value })} /></label>
          <label>COUNTRY<input readOnly value="Australia" /></label>
        </div>
        <p className="checkout-email">{signedIn ? "Your order will also appear in your account." : "Your guest order link will appear after checkout."}</p>
        {error && <p className="checkout-error" role="alert">{error}</p>}
        {!payment?.available && <p className="checkout-error" role="status">{payment === null ? "Checking payment options…" : "Secure payment is temporarily unavailable. No order will be placed."}</p>}
        <button className="button button-orange" disabled={!valid || busy || !payment?.available || quotedShipping === null}>{quotedShipping === null ? "CALCULATING DELIVERY…" : "CONTINUE TO PAYMENT OPTIONS ↗"}</button></> : <><h2>Opening payment options</h2><p>Deliver to {shipping.name}, {shipping.line1}, {shipping.city} {shipping.state} {shipping.postal_code}.</p><p>{busy ? "Please wait while we open secure payment." : "Payment could not be opened. You can retry with the same order."}</p>
        {error && <p className="checkout-error" role="alert">{error}</p>}
        {!busy && <><button type="button" className="checkout-edit" onClick={() => { setError(""); setStep("delivery"); }}>EDIT DELIVERY ADDRESS ↗</button><button className="button button-orange" disabled={!valid || !payment?.available || quotedShipping === null}>TRY PAYMENT AGAIN ↗</button></>}</>}
      </form><aside className="checkout-summary"><h2>YOUR ORDER</h2>
        {lines.map(item => <div className="checkout-item" key={`${item.slug}-${item.size}`}>
          {item.product && <img src={item.product.image} alt={item.product.name} />}
          <div><strong>{item.product?.name ?? "Unavailable product"}</strong><span>{item.size} · Qty {item.quantity}</span>{item.variant?.originalPrice && <span>SALE ITEM · FINAL SALE FOR CHANGE-OF-MIND RETURNS</span>}</div>
          <strong>{money((item.variant?.price ?? item.product?.price ?? 0) * item.quantity)}</strong>
        </div>)}
        {!valid && <p className="checkout-error" role="alert">An item is unavailable. Please update your bag before placing the order.</p>}
        <div className="checkout-total"><span>SUBTOTAL</span><strong>{money(subtotal)}</strong></div>
        <div className="checkout-coupon"><label htmlFor="coupon-code">DISCOUNT CODE</label><div><input id="coupon-code" value={couponCode} maxLength={30} onChange={event => { setCouponCode(event.target.value.toUpperCase()); setCoupon(null); setCouponMessage(""); }} placeholder="Enter code" /><button type="button" onClick={() => void applyCoupon()}>APPLY</button></div>{couponMessage && <small role="status">{couponMessage}</small>}</div>
        {appliedCoupon && <div className="checkout-total"><span>DISCOUNT ({appliedCoupon.code})</span><strong>−{money(appliedCoupon.discountCents / 100)}</strong></div>}
        <FreeShippingProgress amountCents={shippingBasisCents} />
        <div className="checkout-total"><span>SHIPPING</span><strong>{quotedShipping === null ? "To be quoted" : money(quotedShipping / 100)}</strong></div>
        {quotedShipping !== null && <div className="checkout-total checkout-grand"><span>{ewayMode !== "none" && ewayMode !== null ? "TOTAL DUE" : "ESTIMATED TOTAL"}</span><strong>{money((subtotalCents - (appliedCoupon?.discountCents ?? 0) + quotedShipping) / 100)}</strong></div>}
        <PurchaseReassurance returnsOnly />
        <p>Prices are in AUD and include GST. {quotedShipping === null ? "Delivery rates for your state are pending; payment will open after the total is confirmed." : ewayMode !== "none" && ewayMode !== null ? payment?.provider === "stripe" ? "The total due includes delivery; Stripe will show the eligible payment methods." : "The total due includes delivery; eWAY will confirm your payment." : "Secure payment is temporarily unavailable."}</p>
      </aside></div>}
  </div>;
}
