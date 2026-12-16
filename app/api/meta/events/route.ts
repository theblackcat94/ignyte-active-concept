import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { metaConversionsEnabled, sendMetaConversion } from "@/lib/meta-conversions";

export const runtime = "nodejs";

const input = z.object({
  eventName: z.enum(["PageView", "ViewContent", "AddToCart", "InitiateCheckout"]),
  eventId: z.uuid(),
  path: z.string().max(150).regex(/^\/[a-z0-9/-]*$/),
  data: z.object({
    content_ids: z.array(z.string().regex(/^[a-z0-9-]{1,100}$/)).max(20).optional(),
    content_type: z.literal("product").optional(),
    value: z.number().finite().min(0).max(10000).optional(),
    currency: z.literal("AUD").optional(),
    num_items: z.number().int().min(1).max(20).optional(),
  }).strict(),
}).strict();

export async function POST(request: NextRequest) {
  if (!metaConversionsEnabled()) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  if (request.headers.get("origin") !== "https://ignyteactive.com" ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? 0) > 2048 ||
      request.headers.get("dnt") === "1") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  const { eventName, eventId, path, data } = parsed.data;
  if (/^\/(admin|account|guest|review|unsubscribe)(\/|$)/.test(path) ||
      (eventName === "ViewContent" && !/^\/product\/[a-z0-9-]+\/?$/.test(path)) ||
      (eventName === "AddToCart" && !/^\/product\/[a-z0-9-]+\/?$/.test(path)) ||
      (eventName === "InitiateCheckout" && path !== "/checkout/")) {
    return NextResponse.json({ error: "Invalid event path" }, { status: 400 });
  }
  try {
    const result = await sendMetaConversion({ eventName, eventId, path, data,
      userAgent: request.headers.get("user-agent") ?? "",
      clientIp: request.headers.get("x-real-ip"),
      fbp: request.cookies.get("_fbp")?.value,
      fbc: request.cookies.get("_fbc")?.value });
    return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Meta browser event failed", eventName, error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Event unavailable" }, { status: 503 });
  }
}
