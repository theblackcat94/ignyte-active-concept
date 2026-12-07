import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import SizeGuideContent from "@/components/size-guide-content";
import { asset } from "@/lib/asset";
import { firstFitReassuranceVisible } from "@/lib/first-fit-promise";

export const metadata: Metadata = { title: "Size guide | Ignyte Active", description: "Compare your measurements with the Ignyte Active size guide and learn how to measure for sports bras, tops, bottoms and socks.", alternates: { canonical: "/size-guide/" } };

export default function SizeGuidePage() {
  return <main className="size-guide-page section-wrap">
    <div className="breadcrumb"><Link href="/">HOME</Link><span>/</span><span>SIZE GUIDE</span></div>
    <span className="eyebrow">IGNYTE / FIND YOUR FIT</span>
    <h1>SIZE GUIDE<span>.</span></h1>
    <p className="size-guide-intro">Choose a category for the measurements that matter to your fit.</p>
    {firstFitReassuranceVisible && <p className="size-guide-intro"><strong>A better fit, at no extra cost.</strong> New to IGNYTE? One complimentary size exchange request for eligible full-price items on your first order. Terms apply. <Link href="/ignyte-fit-guarantee/">Explore The IGNYTE Fit Guarantee™ ↗</Link></p>}
    <div className="size-guide-layout">
      <SizeGuideContent showTabs />
      <aside className="size-guide-editorial" aria-label="Explore Ignyte products">
        <Link href="/product/seamless-legging-aurora/" className="size-guide-product">
          <Image src={asset("/images/jacob-2026-10/ign-lgs-jac/ign-lgs-jac-seamless-leggings-aurora-main-01.jpg")} alt="Model wearing Ignyte Seamless Leggings in Aurora" width={1800} height={2400} sizes="(min-width: 1200px) 340px, 50vw" />
          <span>SEAMLESS LEGGINGS <span aria-hidden="true">↗</span></span>
        </Link>
        <Link href="/product/motion-sports-bra-black/" className="size-guide-product">
          <Image src={asset("/images/jacob-2026-10/ign-motsbr-blk/ign-motsbr-blk-motion-sports-bra-black-main-01.jpg")} alt="Model wearing Ignyte Motion Sports Bra in black" width={1800} height={2400} sizes="(min-width: 1200px) 340px, 50vw" />
          <span>MOTION SPORTS BRA <span aria-hidden="true">↗</span></span>
        </Link>
      </aside>
    </div>
  </main>;
}
