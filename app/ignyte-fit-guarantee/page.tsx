import type { Metadata } from "next";
import FirstFitPromiseView from "@/components/first-fit-promise-view";
import { firstFitPublic } from "@/lib/first-fit-promise";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dev.ignyteactive.com";

export const metadata: Metadata = {
  title: "The IGNYTE Fit Guarantee™ | IGNYTE Active",
  description: "A better fit, at no extra cost. New to IGNYTE? One complimentary size exchange request for eligible full-price items on your first order. Terms apply.",
  alternates: { canonical: new URL("/ignyte-fit-guarantee/", siteUrl).toString() },
  robots: firstFitPublic ? undefined : { index: false, follow: false },
};

export default function IgnyteFitGuaranteePage() {
  return <FirstFitPromiseView />;
}
