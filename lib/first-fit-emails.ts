import { escapeHtml, layout, type EmailDesign } from "@/lib/email-templates";
import type { ReturnItem } from "@/lib/returns";

export type FirstFitMailRecord = {
  customer_name: string;
  reference: string;
  items: { product_name: string; current_size: string; requested_size: string; quantity: number }[];
};

export type FirstFitExchangeItem = {
  order_item_id: string;
  requested_size: string;
  quantity: number;
};

export function firstFitMailRecord(
  customer_name: string, reference: string,
  purchased: Pick<ReturnItem, "order_item_id" | "product_name" | "size">[],
  requested: FirstFitExchangeItem[],
): FirstFitMailRecord | null {
  if (!Array.isArray(requested) || requested.length === 0) return null;
  const items = requested.map(exchange => {
    const item = purchased.find(row => row.order_item_id === exchange.order_item_id);
    return item ? { product_name: item.product_name, current_size: item.size,
      requested_size: exchange.requested_size, quantity: exchange.quantity } : null;
  });
  return items.some(item => !item) ? null : { customer_name, reference, items: items as FirstFitMailRecord["items"] };
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL || "https://dev.ignyteactive.com";
const paragraph = (value: string) => `<p style="margin:0 0 18px;font-size:16px;line-height:1.6">${escapeHtml(value)}</p>`;
const firstName = (record: FirstFitMailRecord) => record.customer_name.trim().split(/\s+/)[0] || "there";
const itemLines = (record: FirstFitMailRecord) => record.items.map(item =>
  `${item.quantity} × ${item.product_name}: ${item.current_size} → ${item.requested_size}`);

export function firstFitReceivedEmail(record: FirstFitMailRecord): EmailDesign {
  const body = [
    `Hi ${firstName(record)},`,
    "We've received your IGNYTE Fit Guarantee exchange request.",
    `Return reference: ${record.reference}`,
    "Items requested:",
    ...itemLines(record),
    "We'll review the details and email you with the next steps. Please don't send your items back until you've received our instructions.",
    "The IGNYTE Team",
  ];
  return { subject: "Let's get your IGNYTE fit right", html: layout("THE IGNYTE FIT GUARANTEE™_", "YOUR FIT MATTERS.", body.map(paragraph).join(""), site()), text: body.join("\n\n") };
}

export function firstFitApprovedEmail(record: FirstFitMailRecord, approvedInstructions: string): EmailDesign {
  const body = [
    `Hi ${firstName(record)},`,
    "Your IGNYTE Fit Guarantee exchange has been approved. Here's how to return your original items.",
    approvedInstructions,
    `Your return reference: ${record.reference}`,
    "Items approved:",
    ...itemLines(record),
    "Once your return has been received and inspected, we'll arrange your replacement sizes.",
    "The IGNYTE Team",
  ];
  return { subject: "Your IGNYTE size exchange is approved", html: layout("THE IGNYTE FIT GUARANTEE™_", "LET'S MAKE IT FIT.", body.map(paragraph).join(""), site()), text: body.join("\n\n") };
}

export function firstFitDispatchedEmail(record: FirstFitMailRecord, trackingUrl: string): EmailDesign {
  const url = new URL(trackingUrl);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error("Tracking URL must be a web URL");
  const body = [
    `Hi ${firstName(record)},`,
    "Good news. Your replacement IGNYTE items are on their way.",
    "Items dispatched:",
    ...itemLines(record),
    `Track your delivery: ${url.toString()}`,
    "We hope the new sizes are the perfect fit.",
    "BUILT FOR THE BURN™",
    "The IGNYTE Team",
  ];
  return { subject: "Your new IGNYTE fit is on its way 🔥", html: layout("THE IGNYTE FIT GUARANTEE™_", "ROUND TWO. BETTER FIT.", body.map(line =>
    line.startsWith("Track your delivery:") ? `<p style="margin:0 0 18px"><a href="${escapeHtml(url.toString())}">TRACK YOUR DELIVERY ↗</a></p>` : paragraph(line)).join(""), site()), text: body.join("\n\n") };
}
