export const META_PIXEL_ID = "1156356513884040";

export function metaPixelAvailable(): boolean {
  return typeof window !== "undefined" && window.location.hostname === "ignyteactive.com" &&
    navigator.doNotTrack !== "1" && typeof window.fbq === "function";
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackMetaPurchase(orderId: string, totalCents: number): boolean {
  if (!metaPixelAvailable() || !/^[a-f0-9-]{36}$/i.test(orderId) || !Number.isSafeInteger(totalCents) || totalCents < 0) return false;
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
