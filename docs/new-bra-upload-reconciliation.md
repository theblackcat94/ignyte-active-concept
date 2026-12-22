# New sports bra upload reconciliation

Source check: the live IGNYTE Product Upload Planner, Mintsoft production client 51 (BIGGERA WATERS warehouse 5), and the shared `Hucia sports bra photo` Google Drive folder. The quantities in this table are the initial reconciliation snapshot; live website stock is refreshed from Mintsoft.

| Website listing | Exact Mintsoft SKU family | Sizes | Mintsoft units | Drive folder | Planner state |
| --- | --- | --- | ---: | --- | --- |
| Aero Sports Bra / Black | `ING-AERO-BRA-BLK-` | S, M, L | 105 | Aero black sports bra | Product copy and SKUs entered; no variant/media rows |
| Aero Sports Bra / Blue | `ING-AERO-BRA-BLU-` | S, M, L | 99 | Aero blue sports bra | SKUs entered; Blue omitted from Products colour list |
| Aero Sports Bra / Merlot | `ING-AERO-BRA-MER-` | S, M, L | 101 | Aero merlot sports bra | Product copy and SKUs entered; no variant/media rows |
| Fuse Sports Bra / Black | `ING-FUSE-BRA-BLK-` | S, M, L | 116 | Fuse black sports bra | Product copy Approved and SKUs entered; older hold rows stale |
| Fuse Sports Bra / Blue | `ING-FUSE-BRA-BLU-` | S, M, L | 118 | Fuse blue sports bra | Product copy Approved and SKUs entered; older hold rows stale |
| Trinity Sports Bra / Black | `ING-TRNY-BRA-BLK-` | S, M, L | 101 | Trinity black sports bra | Product copy To confirm; no variant/media rows |
| Trinity Sports Bra / Blue | `ING-TRNY-BRA-BLU-` | S, M, L | 71 | Trinity blue sports bra | Product copy To confirm; old Sold out rows stale |
| Trinity Sports Bra / Merlot | `ING-TRNY-BRA-MER-` | S, M, L | 104 | Trinity merlot sports bra | Product copy To confirm; old Sold out rows stale |

The owner supplied `Hucia sports bra photo-20261222T085501Z-1-001.zip`. It contains 53 original photos across all eight colourways. Each set was reviewed as a contact sheet, and its first numbered image was selected as the main image. All 53 were converted into 1600 × 2400 or smaller progressive JPEGs under `public/images/new-bras-2026-12/`, preserving their original aspect ratios and visual content. The resulting site assets total approximately 15.6 MB. Gallery images follow the source numbering.

The eight listing records and 24 exact variants are recorded in `data/new-bras-2026-12.json`. `scripts/import-new-bras.mjs` created unpublished drafts after checking exact SKUs against Mintsoft. The media was deployed to AWS production. Zach then approved publishing all eight colourways. `scripts/publish-new-bras.mjs` checked the drafts, all 53 deployed images, prices, every active website SKU, and a fresh Mintsoft stock snapshot before activating all eight listings. The stock snapshot updated all 73 active website variants. All eight live product pages returned HTTP 200 with A$80 prices and matching images; the production Stripe availability endpoint returned available.

## Follow-up

1. Correct Mintsoft's A$0 master price on `ING-TRNY-BRA-MER-L` to A$80. The website charges A$80 and sends that paid unit price with each order; this master discrepancy remains warehouse-side.
2. Complete the 24 exact SKU rows in the planner's Variants and VA Upload tabs, and clear stale no-SKU/Sold out holds after matching exact Mintsoft SKUs. Mintsoft's Trinity Blue product names are blank; preserve the verified SKU mapping.
3. Ask the team to visually inspect the eight live listings on mobile and desktop. The automated check covered page response, name, price and main image but was not a real-money checkout.

Production listing and stock changes were made only after Zach's approval. The website remains hosted on AWS at `ignyteactive.com`.
