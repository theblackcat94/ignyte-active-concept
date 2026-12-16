import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { META_PIXEL_ID } from "@/lib/meta-pixel";

export type MetaEventName = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase";
export type MetaCustomData = { content_ids?: string[]; content_type?: "product"; value?: number; currency?: "AUD"; num_items?: number; order_id?: string };

type Conversion = {
  eventName: MetaEventName;
  eventId: string;
  path: string;
  userAgent: string;
  clientIp?: string | null;
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  data?: MetaCustomData;
};

export function metaConversionsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SITE_URL === "https://ignyteactive.com" && Boolean(process.env.META_CONVERSIONS_ACCESS_TOKEN);
}

export async function sendMetaConversion(event: Conversion): Promise<"disabled" | "sent"> {
  if (!metaConversionsEnabled()) return "disabled";
  if (!event.userAgent) throw new Error("Meta client user agent is missing");
  const userData: Record<string, string> = { client_user_agent: event.userAgent };
  if (event.clientIp && isIP(event.clientIp)) userData.client_ip_address = event.clientIp;
  if (event.email) userData.em = createHash("sha256").update(event.email.trim().toLowerCase()).digest("hex");
  if (event.fbp && /^fb\.1\.\d+\.\d+$/.test(event.fbp)) userData.fbp = event.fbp;
  if (event.fbc && /^fb\.1\.\d+\.[A-Za-z0-9_-]+$/.test(event.fbc)) userData.fbc = event.fbc;
  const payload = {
    data: [{
      event_name: event.eventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: event.eventId,
      action_source: "website",
      event_source_url: `https://ignyteactive.com${event.path}`,
      user_data: userData,
      ...(event.data ? { custom_data: event.data } : {}),
    }],
    ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
  };
  const response = await fetch(`https://graph.facebook.com/v25.0/${META_PIXEL_ID}/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.META_CONVERSIONS_ACCESS_TOKEN}` },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Meta Conversions API returned HTTP ${response.status}`);
  const result: { events_received?: number } = await response.json();
  if (result.events_received !== 1) throw new Error("Meta Conversions API did not accept the event");
  return "sent";
}
