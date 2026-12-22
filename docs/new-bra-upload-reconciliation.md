# New sports bra upload reconciliation

Source check: the live IGNYTE Product Upload Planner, Mintsoft production client 51 (BIGGERA WATERS warehouse 5), and the shared `Hucia sports bra photo` Google Drive folder. This is a preparation record, not an instruction to publish. Mintsoft quantities are a point-in-time check and must be refreshed before activation.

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

The eight listing records and 24 exact variants are prepared in `data/new-bras-2026-12.json`. `scripts/import-new-bras.mjs` validates that manifest and the media, compares exact SKUs with the live catalogue and Mintsoft, and creates unpublished drafts only when run with `--apply`. Its local dry run and production build passed. The authorized SSH route to the build machine has been verified; the live preflight and draft import remain outstanding.

## Before activation

1. Zach confirmed A$80 as the website price for every Aero and Trinity size and colour. The Fuse planner SKU audit also lists A$80. Mintsoft still reports A$0 on `ING-TRNY-BRA-MER-L`; correct or explicitly accept that warehouse-side discrepancy before launch.
2. Zach approved using the planner's Aero and Trinity copy with spelling/grammar cleanup and no unsupported performance or certification claims. Black, Blue and Merlot are the approved colour names. Mintsoft's Trinity Blue product names are blank; preserve the exact SKU mapping.
3. Complete the 24 exact SKU rows in the planner's Variants and VA Upload tabs. Remove the stale no-SKU and Sold out holds only after matching each exact Mintsoft SKU.
4. Run the importer against the owner-only production environment as a dry run, deploy the media, then create the eight drafts. Review each preview before activation.
5. Refresh Mintsoft stock immediately before publication, ensure the site's stock sync recognises all 24 SKUs, and check each live size/colour on the website after activation.

No live product, price, stock, or website media was changed as part of this reconciliation. The prepared images are local repository files until deployed.
