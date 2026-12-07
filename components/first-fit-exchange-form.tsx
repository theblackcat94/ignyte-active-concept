"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { browserDb, commerceConfigured } from "@/lib/commerce";
import type { PurchasedItem } from "@/lib/returns";

type Choice = { item: PurchasedItem; sizes: { size: string; available_quantity: number }[] };
type Selection = { quantity: number; requested_size: string; reason: string };

export default function FirstFitExchangeForm() {
  const [orderId, setOrderId] = useState(""); const [email, setEmail] = useState("");
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [comments, setComments] = useState("");
  const [accepted, setAccepted] = useState(false); const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""); const [reference, setReference] = useState("");
  const requestId = useRef("");
  useEffect(() => {
    const order = new URLSearchParams(location.search).get("order");
    const timer = order ? setTimeout(() => setOrderId(order), 0) : null;
    if (commerceConfigured) void browserDb().auth.getSession().then(({ data }) => setEmail(data.session?.user.email || ""));
    return () => { if (timer) clearTimeout(timer); };
  }, []);
  async function headers(): Promise<Record<string, string>> {
    const session = commerceConfigured ? (await browserDb().auth.getSession()).data.session : null;
    return session ? { Authorization: `Bearer ${session.access_token}` } : {};
  }
  async function lookup() {
    setBusy(true); setMessage(""); setChoices([]); setSelections({});
    try {
      const response = await fetch(`/api/first-fit/requests/?${new URLSearchParams({ order_id: orderId.trim(), email: email.trim() })}`, { headers: await headers(), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "We couldn't verify your order.");
      setChoices(result.choices || []);
      setMessage(result.choices?.length ? "Order verified. Select every item that needs a size exchange in this one request." : "We couldn't find a confirmed full-price item on this order. Contact support if you think this is incorrect.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Order lookup is unavailable."); }
    finally { setBusy(false); }
  }
  function setSelection(id: string, value: Selection | null) {
    setSelections(current => {
      const next = { ...current };
      if (value) next[id] = value; else delete next[id];
      return next;
    });
  }
  const items = Object.entries(selections).map(([order_item_id, selection]) => ({ order_item_id, ...selection }));
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || !items.length || !accepted) return;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/first-fit/requests/", { method: "POST", headers: { ...(await headers()), "Content-Type": "application/json" }, body: JSON.stringify({ client_request_id: requestId.current, order_id: orderId.trim(), email: email.trim(), items, comments }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Your request could not be submitted.");
      setReference(result.reference);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Your request could not be submitted."); }
    finally { setBusy(false); }
  }
  return <main className="return-submit-page section-wrap first-fit-request-preview"><div className="breadcrumb"><Link href="/">HOME</Link><span>/</span><Link href="/ignyte-fit-guarantee/">THE IGNYTE FIT GUARANTEE</Link><span>/</span><span>REQUEST</span></div>
    {reference ? <section className="return-success" role="status" aria-live="polite"><span className="eyebrow">REQUEST RECEIVED_</span><h1>LET&apos;S GET YOUR FIT RIGHT.</h1><p>We&apos;ve received your IGNYTE Fit Guarantee request.</p><strong>Reference: {reference}</strong><p>Our team will review your details and email you with the next steps. Please don&apos;t return your items until you&apos;ve received our instructions.</p></section>
      : <><span className="eyebrow">THE IGNYTE FIT GUARANTEE™_</span><h1>REQUEST A SIZE EXCHANGE.</h1><p>Sign in with the purchasing account or use the browser where you checked out as a guest. An order number alone cannot open an order.</p><p>Select every item needing a different size now. The guarantee allows one combined exchange request for your first eligible order.</p>
        <form className="return-form" onSubmit={event => void submit(event)}><fieldset><legend>YOUR ORDER_</legend><div className="return-fields"><label>Order number<input required value={orderId} onChange={event => { setOrderId(event.target.value); setChoices([]); setSelections({}); }} /></label><label>Email address<input required type="email" value={email} onChange={event => { setEmail(event.target.value); setChoices([]); setSelections({}); }} /></label></div><button type="button" className="return-lookup" disabled={busy} onClick={() => void lookup()}>{busy ? "CHECKING…" : "FIND MY ORDER ↗"}</button></fieldset>
          {choices.length > 0 && <><fieldset><legend>ITEMS TO EXCHANGE_</legend>{choices.map(choice => {
            const selected = selections[choice.item.id];
            return <div className="return-item" key={choice.item.id}>
              <label className="return-item-select"><input type="checkbox" checked={Boolean(selected)} onChange={event => setSelection(choice.item.id, event.target.checked ? { quantity: 1, requested_size: "", reason: "" } : null)} /> {choice.item.product_name} · {choice.item.colour} · {choice.item.size} (purchased: {choice.item.quantity})</label>
              {selected && <div className="return-fields"><label>Quantity to exchange<input required type="number" min={1} max={Math.min(20, choice.item.quantity)} value={selected.quantity} onChange={event => setSelection(choice.item.id, { ...selected, quantity: Number(event.target.value), requested_size: "" })} /></label><label>Replacement size<select required value={selected.requested_size} onChange={event => setSelection(choice.item.id, { ...selected, requested_size: event.target.value })}><option value="">Select another size</option>{choice.sizes.map(option => <option key={option.size} value={option.size} disabled={option.available_quantity < selected.quantity}>{option.size}{option.available_quantity >= selected.quantity ? "" : " — unavailable"}</option>)}</select></label><label>What wasn&apos;t right about the fit?<textarea required minLength={5} maxLength={1000} rows={3} value={selected.reason} onChange={event => setSelection(choice.item.id, { ...selected, reason: event.target.value })} /></label></div>}
            </div>;
          })}<label>Additional comments (optional)<textarea maxLength={3000} rows={3} value={comments} onChange={event => setComments(event.target.value)} /></label></fieldset><label className="return-item-select"><input required type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /> I have included every item I want to exchange in this one request. I will wait for instructions before returning them. My Australian Consumer Law rights are unaffected.</label><button className="button button-orange" disabled={busy || !items.length || !accepted}>{busy ? "SENDING REQUEST…" : `REQUEST ${items.length} ITEM${items.length === 1 ? "" : "S"} ↗`}</button></>}
          {message && <p role="alert" className="return-hint">{message}</p>}</form></>}
  </main>;
}
