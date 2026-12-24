# PROJECT_CONTEXT.md

> **READ THIS FILE FIRST, IN FULL, AT THE START OF EVERY SESSION AND BEFORE EVERY NEW TASK.**
> This file is the single source of truth for the project. If your memory of the project conflicts with this file or with the actual code, the file and the code win.

---

## 0. How to use this file (agent instructions)

1. At session start: read this file, then read the files listed in section 6 that relate to your task.
2. Before finishing any task: update sections 7 (Progress Log), 8 (Decisions) and 9 (Open Issues) if anything changed. Keep entries short and dated.
3. If this file is getting long, summarize old log entries into a few lines. Never delete decisions.
4. Never ask me to repeat anything that is already written here.

---

## 1. Project summary

- **Name:** Management / Barcode Scanner App
- **Live URL:** https://managment-eta.vercel.app/
- **Hosting:** Vercel. Source on GitHub (repo URL: `https://github.com/tahakaleemi007/managment`).
- **Owner:** Taha
- **What it is:** a web app that started as a barcode scanner and is being extended into a small shop-management system: product registration, GST billing, inventory and reports.
- **Primary users:** a small shop owner and staff, mostly on phones (mobile-first), using the camera to scan.
- **Currency / region:** INR (₹), India, GST rules apply. Use Indian number formatting (₹1,23,456.78).

## 2. Build phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Barcode scanner (already built and live) | Done |
| 1 | Product registration from scan (name, price, GST mandatory; rest optional) | Done |
| 2 | Billing / POS with GST invoice (PDF, print, thermal) | Done |
| 3 | Inventory, stock ledger, reports dashboard, roles | Done |

Work on ONE phase at a time. Do not start a later phase until the current one is tested and committed.

## 3. Tech stack

> The agent must NOT assume the stack. Read `package.json`, the config files and the folder structure, then fill this table in once and keep it accurate.

| Item | Value |
|---|---|
| Framework / language | React 19.3.1 + TypeScript 6.0.3 + Vite 8.4.4 (PWA via `vite-plugin-pwa` 2.0.0) |
| Package manager | npm 11.19.1 |
| Styling / UI library | Custom CSS (`src/index.css`) + `lucide-react` 1.94.0 |
| Barcode scanning library | `html5-qrcode` 2.3.9 (plus `qrcode` 1.5.4 & `jsbarcode` 3.12.3 for generation) |
| Database / backend | Supabase Postgres (`public.products`) + Supabase Storage (`product-images`) via `@supabase/supabase-js` |
| PDF / export libraries | `jspdf` 4.2.1, `jszip` 3.10.2, custom CSV & Excel XML (`src/lib/productValidation.ts`) |
| Test framework | Vitest 5.1.2 + `@testing-library/react` 16.3.3 (`jsdom`) |
| Node version | v24.22.1 (CI: Node 22) |

## 4. Non-negotiable product rules

**Product registration**
- Mandatory: **Product Name, Price, GST %**. Everything else is optional and must NEVER block saving.
- Barcode is unique. Duplicate barcodes are blocked with a clear message and an "Open existing product" option.
- Optional fields: category, brand, size/color/variant, SKU, HSN, cost price, stock qty, unit, description, image.

**GST and money**
- Each product has a `price_includes_gst` flag. Inclusive: `taxable = price / (1 + gst/100)`. Exclusive: `gst = taxable * gst/100`.
- GST breakup is grouped by rate, split into CGST + SGST (intra-state) or IGST (inter-state).
- Keep full precision internally, round to 2 decimals only at the final total.
- Past invoices must never change when a product is edited later: snapshot name, price and GST on each bill item.

**Data safety**
- Never hard-delete bills. Cancel them with a reason (soft cancel).
- Stock movements go in an append-only ledger.
- Secrets live in environment variables, never in code or in this file.

## 5. Anti-hallucination rules

These rules apply to every task.

1. **Never invent** files, functions, components, routes, env variables, table or column names, package names or API endpoints. Check that they exist by reading the code or searching the repo before using them.
2. **If you are not sure, say so.** Write "I could not verify X" and either check it or ask me. A guess presented as a fact is the worst possible outcome.
3. **Verify packages before adding them.** Confirm the package exists on npm and check its current API from the docs or installed `node_modules` types. Do not rely on memory of the API.
4. **Do not assume library versions.** Read `package.json` and the lockfile.
5. **Read before you edit.** Open the actual file and base changes on its current contents, never on what you remember from earlier in the session.
6. **Do not claim something works unless you ran it.** Report exactly what you ran (build, tests, manual check) and what the output was. If you could not run something, say so.
7. **No silent scope changes.** Do not rename, delete or restructure things I did not ask for. If you think a refactor is needed, propose it first.
8. **Do not fabricate data** (sample prices, GST rates, HSN codes, tax rules). If a value is required and unknown, ask or leave a clearly marked TODO.
9. **Tax and legal accuracy:** GST slabs and invoice requirements change. When unsure, flag it for me to verify with an accountant instead of stating it as certain.
10. **Keep answers grounded:** when explaining a change, point to the file and line or function you changed.

## 6. Project map (keep updated)

> Fill in from the real repo. Keep one line per important file. Remove anything that does not exist.

```
/                     root: package.json, vite.config.ts, capacitor.config.ts, tsconfig.json, vercel.json, index.html, .env.example, PROJECT_CONTEXT.md
  .github/workflows/  deploy.yml, android-apk.yml (CI Capacitor Android APK build & GitHub Release)
  android/            Capacitor Android native project (AndroidManifest camera permissions, signed release config)
  supabase/migrations/202612200001_create_products.sql, 202612200002_inventory_billing_reports_roles.sql, 202612200003_admin_user_controls.sql, 202612240001_mart_storefront_orders.sql
  src/
    App.tsx           Main shell, path routing, dynamic SEO title/meta, mobile hamburger drawer, footer, role-gated navigation
    config/           siteInfo.ts (brand metadata, custom domain, APK download URL, configurable tel:/mailto: links)
    components/       AuthGate.tsx, BarcodeScanner.tsx, BarcodeScanModal.tsx, BillCheckoutPanel.tsx, DownloadAppView.tsx, LegalViews.tsx, NotFoundView.tsx, ProductCard.tsx, ProductForm.tsx
    features/
      scanner/        ScannerView.tsx (scan-to-lookup, register/edit flow, continuous mode, POS checkout)
      products/       ProductsView.tsx (paginated search, category filter, sort, edit/delete, CSV/Excel)
      inventory/      InventoryView.tsx (Stock In/+1 scan, Adjustments, Stock-take, Variants, Low Stock, Bills & Returns/Credit Notes, Stock Ledger)
      reports/        ReportsView.tsx (KPIs, SVG charts, Sales/GST/Valuation/Profit/Dead Stock reports, Audit log, CSV/Excel/PDF, full backup)
      generator/      GeneratorView.tsx
      history/        HistoryView.tsx
      settings/       SettingsView.tsx (preferences, Admin Staff/Admin user management, JSON backup)
    lib/              gst.ts, productValidation.ts, barcodeFieldHelpers.ts, productsApi.ts, inventoryApi.ts, authApi.ts, reportsEngine.ts, reportExports.ts, supabase.ts, storage.ts, feedback.ts, smartParser.ts, checkDigits.ts, codeRenderer.ts, qrPayloads.ts
    types/            barcode.ts, product.ts, inventory.ts
  public/             PWA icons, favicons, 404.html, robots.txt, sitemap.xml
```

**Key modules (fill in once they exist):**
- Scanner component: `src/components/BarcodeScanner.tsx` + `src/features/scanner/ScannerView.tsx`
- Product form + validation: `src/components/ProductForm.tsx` + `src/lib/productValidation.ts`
- Product card: `src/components/ProductCard.tsx`
- Product list + CSV/Excel: `src/features/products/ProductsView.tsx`
- Billing / POS checkout: `src/components/BillCheckoutPanel.tsx` + `src/lib/inventoryApi.ts`
- Inventory & stock ledger: `src/features/inventory/InventoryView.tsx`
- Reports & exports: `src/features/reports/ReportsView.tsx` + `src/lib/reportsEngine.ts` + `src/lib/reportExports.ts`
- Auth & roles: `src/components/AuthGate.tsx` + `src/lib/authApi.ts`
- GST calculation engine: `src/lib/gst.ts` (`src/lib/gst.test.ts`)
- DB client / schema: `src/lib/supabase.ts`, `supabase/migrations/202612200001_create_products.sql`, `supabase/migrations/202612200002_inventory_billing_reports_roles.sql`, `supabase/migrations/202612200003_admin_user_controls.sql`
- Invoice / PDF generation: `src/lib/reportExports.ts` (`exportInvoicePdf`, `exportCreditNotePdf`, `printThermalInvoice`)

## 7. Progress log (newest first)

Format: `YYYY-MM-DD | phase | what was done | files touched | tested how | status`

- 2026-12-24 | MART Phase 1 | Added additive storefront DB schema (`orders`, `order_items`, `storefront_products` view excluding `cost_price`, strict `auth.uid()` RLS, `place_store_order` atomic checkout RPC with stock-ledger sync), locked authenticated MART customers out of internal POS tables/mutations, and restricted the management/scanner portal to Admin accounts only | `supabase/migrations/202612240001_mart_storefront_orders.sql`, `src/lib/authApi.ts`, `src/components/AuthGate.tsx`, `src/App.tsx`, `src/App.test.tsx` | Postgres `DO $$` isolation/oversell rollback tests, `npm run typecheck`, `npm run lint`, `npm test` | done
- 2026-12-21 | Mobile App | Added Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`) Android project with HTTPS WebView scheme, `CAMERA`/`VIBRATE`/`FLASHLIGHT` permissions, release signing config, GitHub Actions APK CI + public GitHub Release (`BarcodeStudio.apk`), and public `/download` landing page with QR code + LinkedIn share flow | `capacitor.config.ts`, `package.json`, `.gitignore`, `eslint.config.js`, `.env.example`, `.github/workflows/android-apk.yml`, `android/app/src/main/AndroidManifest.xml`, `android/app/build.gradle`, `src/config/siteInfo.ts`, `src/components/DownloadAppView.tsx`, `src/App.tsx`, `src/App.test.tsx`, `vite.config.ts`, `public/sitemap.xml` | `npm run typecheck`, `npm run lint`, `npm test` (41 passed), `npm run cap:sync` | done
- 2026-12-21 | Frontend Audit | Completed 34-item UX, responsive, link, SEO, design-rule, legal, and domain audit: overflow/320-768px fixes, >=44px tap targets, animated accessible hamburger drawer, path routing + clickable logo + footer `tel:`/`mailto:` + dynamic copyright year, per-page title/meta/canonical/OG tags, 16x16 & 32x32 PNG favicons, removed em dashes & 999px pill radii, cleaned placeholder text, added `PrivacyPolicyView` (`/privacy`) and `TermsView` (`/terms`) linked from footer and forms, `NotFoundView` + `vercel.json` + `public/404.html`, configurable `VITE_SITE_URL` domain + dynamic `sitemap.xml` & `robots.txt`, explicit image dimensions + client-side WebP compression | `index.html`, `vite.config.ts`, `vercel.json`, `.env.example`, `public/404.html`, `public/robots.txt`, `public/sitemap.xml`, `public/favicon-16x16.png`, `public/favicon-32x32.png`, `scripts/generate-icons.mjs`, `src/config/siteInfo.ts`, `src/components/LegalViews.tsx`, `src/components/NotFoundView.tsx`, `src/components/AuthGate.tsx`, `src/components/BarcodeScanner.tsx`, `src/components/ProductCard.tsx`, `src/components/ProductForm.tsx`, `src/features/generator/GeneratorView.tsx`, `src/features/inventory/InventoryView.tsx`, `src/features/products/ProductsView.tsx`, `src/features/scanner/ScannerView.tsx`, `src/features/settings/SettingsView.tsx`, `src/i18n/strings.ts`, `src/lib/productsApi.ts`, `src/lib/qrPayloads.ts`, `src/index.css`, `src/App.tsx`, `src/App.test.tsx`, `src/features/scanner/ScannerProductFlow.test.tsx` | `npm run typecheck`, `npm run lint`, `npm test` (41 passed), `npm run build` | done
- 2026-12-20 | Phase 2 & 3 | Refined models, charts, modals, and thermal printing: added `admin_update_shop_user` RPC (activate/deactivate & PIN reset), synced bill cart product stock/prices in `App.tsx`, reconciled sales trend & payment charts net of returns, added 58/80mm thermal receipt printing (`printThermalInvoice`), expandable bill items & modal cancel/return dialogs, and paginated full-bill fetch in Reports | `supabase/migrations/202612200003_admin_user_controls.sql`, `src/lib/authApi.ts`, `src/lib/reportsEngine.ts`, `src/lib/reportExports.ts`, `src/App.tsx`, `src/components/BillCheckoutPanel.tsx`, `src/features/inventory/InventoryView.tsx`, `src/features/reports/ReportsView.tsx`, `src/features/settings/SettingsView.tsx`, `src/App.test.tsx`, `src/lib/reportsEngine.test.ts`, `src/features/inventory/InventoryAndBilling.test.tsx` | `npm run typecheck`, `npm run lint`, `npm test` (40 passed), `npm run build` | done
- 2026-12-20 | Phase 2 & 3 | Added persistent GST billing (`bills`, `bill_items`) with atomic stock deduction & soft-cancel restore, append-only `stock_ledger`, Stock In (+1 repeat scan), Adjustments, Stock-take, Variants, Low-Stock alerts + reorder export, Returns + Credit Notes (`credit_notes`), Reports Dashboard (KPIs, SVG charts, Sales/GST/Valuation/Profit/Dead Stock + CSV/Excel/PDF), Admin/Staff PIN login (`shop_users`), `audit_logs`, and full JSON backup | `supabase/migrations/202612200002_inventory_billing_reports_roles.sql`, `src/types/inventory.ts`, `src/lib/inventoryApi.ts`, `src/lib/authApi.ts`, `src/lib/reportsEngine.ts`, `src/lib/reportExports.ts`, `src/components/BillCheckoutPanel.tsx`, `src/components/AuthGate.tsx`, `src/features/inventory/InventoryView.tsx`, `src/features/reports/ReportsView.tsx`, `src/features/settings/SettingsView.tsx`, `src/App.tsx` | `npm run typecheck`, `npm run lint`, `npm test` (39 passed), `npm run build`, live Postgres RPC transaction test | done
- 2026-12-20 | Phase 1 | Added Supabase `products` schema + Storage bucket + server trigger validation, GST engine, `ProductForm`, `ProductCard`, `BarcodeScanner`, scan-to-lookup & continuous mode, `ProductsView` with search/filter/sort/CSV/Excel | `supabase/migrations/202612200001_create_products.sql`, `src/lib/*`, `src/components/*`, `src/features/scanner/ScannerView.tsx`, `src/features/products/ProductsView.tsx`, `src/App.tsx`, `src/index.css` | `npm run typecheck`, `npm run lint`, `npm test` (24 passed), `npm run build`, Postgres SQL checks | done
- `<date>` | Phase 0 | Scanner live on Vercel | n/a | manual | done
- *(add new entries above this line)*

## 8. Decisions log (never delete, only add)

Format: `YYYY-MM-DD | decision | reason`

- 2026-12-20 | Variants stored as child rows in `public.products` linked via `parent_product_id`, and Admin/Staff PIN authentication implemented via `pgcrypto` bcrypt RPCs in Postgres | Keeps variant barcode scanning, stock ledger, and billing uniform without duplicating tables; PIN hashes are never exposed to browser clients.
- 2026-12-20 | Added public Supabase URL and `sb_publishable_...` fallback in `src/lib/supabase.ts` (overridden by env vars when set) | Fixes "Database is not configured" on Vercel deployments where `VITE_SUPABASE_*` env vars aren't set yet; no secret keys are stored in code.
- 2026-12-20 | Phase 1 uses Supabase (`public.products` + `product-images` bucket) with client + Postgres trigger/CHECK validation and open shop RLS (`anon, authenticated`) until Phase 3 adds user auth/roles | Persistent cross-device inventory without blocking single-shop onboarding; secrets kept out of code via `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY`.
- `<date>` | Name, price and GST are the only mandatory product fields | Keeps registration fast; the rest is optional.
- `<date>` | Prices stored with a `price_includes_gst` flag | Shop may enter either type.
- *(add new decisions above this line)*

## 9. Open issues and TODO

- [ ] Connect custom domain in Vercel, update DNS, and set `VITE_SITE_URL` in Vercel environment variables.
- [ ] Replace legal & contact placeholders via `VITE_SHOP_PHONE`, `VITE_SHOP_EMAIL`, `VITE_LEGAL_BUSINESS_NAME`, and `VITE_LEGAL_BUSINESS_ADDRESS`, and have the `/privacy` and `/terms` templates reviewed by counsel.
- [ ] Optionally set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel project settings if rotating or pointing to a different Supabase project.
- [ ] Optional: add Android release keystore secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) in GitHub repository Settings for consistent release signing across app updates and Play Store submission.
- [ ] Optional: add Supabase Auth JWT session tokens if expanding to multi-branch cloud accounts.
- *(agent: add anything you find but were not asked to fix, instead of fixing it silently)*

## 10. Working agreement for every task

1. **Plan first:** summarize your understanding and plan in under 15 lines and wait for no one unless something is ambiguous. If it IS ambiguous, ask one focused question.
2. **Small steps:** implement in small, testable steps. Commit after each working step with a clear message.
3. **Test:** run the build and the tests. Cover the happy path, the edge cases and the error states.
4. **Report:** finish with a short summary covering what changed (files), how it was verified, new env variables, and anything unfinished or uncertain.
5. **Update this file** (sections 3, 6, 7, 8 and 9) before ending the session.

## 11. Definition of done (any task)

- [ ] It builds without errors or new warnings.
- [ ] Tests for new logic pass (especially GST and stock calculations).
- [ ] It works on a mobile viewport.
- [ ] Existing features (scanner, product registration, billing) still work.
- [ ] No secrets in code, and env variables are documented.
- [ ] This file is updated.
- [ ] Committed to GitHub and deployed to Vercel successfully.
