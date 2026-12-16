"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { GOOGLE_ANALYTICS_ID } from "@/lib/google-analytics";
import { useStore } from "@/components/store-provider";
import { trackMetaEvent } from "@/lib/meta-pixel";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export default function AnalyticsTracker() {
  const pathname = usePathname();
  const { products, catalogLoading, catalogError } = useStore();
  const lastProductView = useRef<string | null>(null);
  useEffect(() => {
    if (!pathname || navigator.doNotTrack === "1") return;
    if (!/^\/(admin|account|guest|review|unsubscribe)(\/|$)/.test(pathname)) trackMetaEvent("PageView", pathname);
    if (!/^\/(admin|account|checkout|guest|review|unsubscribe)(\/|$)/.test(pathname)) {
      window.gtag?.("event", "page_view", {
        send_to: GOOGLE_ANALYTICS_ID,
        page_location: `${window.location.origin}${pathname}`,
        page_path: pathname,
      });
    }
    if (!/^\/$|^\/(shop(?:\/[a-z0-9-]+)?|product\/[a-z0-9-]+|support|contact|privacy|terms|wishlist)\/?$/.test(pathname)) return;
    const eventName = pathname.startsWith("/product/") ? "product_view" : "page_view";
    void fetch("/api/analytics", {
      method: "POST", credentials: "omit", keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventName, path: pathname }),
    }).catch(() => {});
  }, [pathname]);
  useEffect(() => {
    const slug = pathname?.match(/^\/product\/([a-z0-9-]+)\/?$/)?.[1];
    if (!slug) { lastProductView.current = null; return; }
    if (catalogLoading || catalogError || lastProductView.current === slug) return;
    const product = products.find(item => item.slug === slug);
    if (!product) return;
    lastProductView.current = slug;
    trackMetaEvent("ViewContent", pathname, { content_ids: [slug], content_type: "product", value: product.price, currency: "AUD" });
  }, [pathname, products, catalogLoading, catalogError]);
  return null;
}
