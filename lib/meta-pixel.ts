export const META_PIXEL_ID = "1156356513884040";

export function metaTrackingAllowed(): boolean {
  return typeof window !== "undefined" && window.location.hostname === "ignyteactive.com" &&
    navigator.doNotTrack !== "1";
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackMetaPurchase(orderId: string, totalCents: number): boolean {
  if (!metaTrackingAllowed() || typeof window.fbq !== "function" || !/^[a-f0-9-]{36}$/i.test(orderId) || !Number.isSafeInteger(totalCents) || totalCents < 0) return false;
  const key = `ignyte_meta_purchase_${orderId}`;
  try {
    if (window.localStorage.getItem(key)) return false;
    // Mark before sending so a reload or another callback cannot count it twice.
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage can be disabled; skip rather than risk repeated purchases.
    return false;
  }
  window.fbq?.("track", "Purchase", { value: totalCents / 100, currency: "AUD" }, { eventID: orderId });
  return true;
}

type BrowsingEvent = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout";
type EventData = { content_ids?: string[]; content_type?: "product"; value?: number; currency?: "AUD"; num_items?: number };

export function trackMetaEvent(eventName: BrowsingEvent, path: string, data: EventData = {}): void {
  if (!metaTrackingAllowed()) return;
  const eventId = crypto.randomUUID();
  window.fbq?.("track", eventName, data, { eventID: eventId });
  void fetch("/api/meta/events/", {
    method: "POST", credentials: "same-origin", keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventName, eventId, path, data }),
  }).catch(() => {});
}
