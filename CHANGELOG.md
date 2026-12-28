# BELM Portal — Change Log

## Red Back button and correct machine count (V1103) — 29 Dec 2026

- A machine whose customer was deleted (Dump Truck) was still counted: the Main Dashboard said 5 and the machine list 4. Machines of deleted customers are now left out of the dashboard, reports, checklist template sync, service and fuel alerts, contracts and the machine lists for requests. Nothing is erased; restoring the customer from the Recycle Bin brings its machine back.
- One red Back button at the top left of every page that has Back; on a phone it is beside Menu. It stays in place while scrolling. It uses the page's own Back action, and closes an opened section or record first. The old scattered Back buttons are hidden.
- Expenses (Billing): the category was white text on a white label; it is readable now. The list has one line per expense with Re-edit and Delete side by side, cards on a phone, a blue mark on the open tab, and a short summary instead of the database notes.
- The same white-on-white fault is fixed in the shared colours for the Finance dashboard, Expense Payment, Invoice List, Proforma, Spare Requests, Home Dashboard, legal pages and the yellow, green and light buttons.
- Finance dashboard: the income/expense chart no longer runs over its title and its scale is right way up; the sample percentages (+12%, +18% ...) that were never real are removed.

## One purchase process shared by all roles (V1102) — 28 Dec 2026

- The Procurement dashboard showed sample rows (Balfour Beatty, PO-2025-0047 ...). They are gone; it now shows only real purchases from Job Cards, Store shortages and Machine Requests.
- New page `/procurement-flow/`: Procurement adds supplier quotations with the proforma file and submits one; Finance approves or returns it with a reason; Procurement issues the Purchase Order (PO-YYYY-0001, PDF); the Store Keeper receives it, in full or in part.
- A price that is not the lowest needs a reason. The person who submits cannot approve (except Admin). The server checks the role at every step.
- Receipt updates the source: Job Card returns to repair when no other spare is missing, Inventory stock and purchase price go up, a Machine Request becomes ready to issue.
- Each hand-off sends a message to the next role. Technicians are told when parts are ready and never see prices.
- Menus: Finance "Purchase Approvals", Store "Incoming Purchases", HOD "Purchase Tracking". HOD follows only.
- Pending Proforma, Purchase Orders and Delivery Tracking used to jump back to the dashboard; they open now. Purchase Records opens again.
- BELM orders can no longer be placed without Finance approval from the old buttons. Direct purchase in Machine Requests stays for small buys, but not for an item already submitted to Finance.
- Supplier chat on every purchase: price request, order, progress and document messages ready in English or Chinese; opens WhatsApp or copies for WeChat; replies, screenshots, voice notes, PDFs and exported chats are saved with the purchase. WhatsApp and WeChat are not connected automatically.
- Finance needs proof of the price: a proforma file or a saved reply of the chosen supplier.
- Import quotations: delivery terms, freight, insurance, duty, VAT and clearing. Quotations are compared by cost to Store, and the buying price of the spare uses it. Real costs can be corrected before the Store receives.
- Import shipment steps (shipped, arrived in Dar, customs, on the way to Store) and a list of missing shipping documents.
- Finance records deposit and balance with the slip ("Supplier Payments"). It does not move money in Bank Controller.
- Suppliers can have a WeChat ID.
- New tables only (procurement_flow, procurement_quotes, procurement_flow_events, procurement_chat, procurement_payments) and one new column (suppliers.wechat); no existing data is changed.

## Bank Controller cards open their own full page (V1101) — 28 Dec 2026

- The Bank Controller dashboard shows only the Financial Snapshot. Accounts, Debt & Profit, VAT & TRA, Review, Withdrawals, Customer Debt and Bank Audit are each a full page of their own with their own link, opened from a card or from the bar on top. "← Bank Dashboard" and the browser / phone Back button return to the dashboard.
- Fixed: "Provisional Operating Loss / Margin" and "Cost of Goods" cards did nothing when pressed.
- Links such as /bank-controller/?view=vat open the right page. With a single bank account it is selected automatically.

## Spare prices hidden from the Technician (V1100) — 28 Dec 2026

- Spare Parts Request Reports: the four TZS boxes and the cost columns are gone for Technicians, on screen and in the CSV / PDF. Requested, issued and bought items, quantities and status still show.
- Request Spare / Oil / Fuel: no costs for people who only request (Technician, Operator), including the timeline text and the PDF / CSV.
- The server no longer sends spare prices to a Technician (service parts, inventory, purchase receipts, Machinery Cost Report). The "purchased, ready to issue" message carries no price.
- Admin, HOD - WORKSHOP, Store Keeper, Procurement and Finance see prices as before.

## Operator Reports moved off the Technician (V1099) — 28 Dec 2026

- My Reports no longer shows "Operator Reports" (Daily Machine Operation, Daily Operator Checklist, Fuel Consumption, Machine Fault / Breakdown) to Technicians, BELM or customer side. The server refuses them too.
- Machine Operator keeps all four in My Reports; My Reports is now also in the menu of operators who sign in with a PIN. Admin and HOD - WORKSHOP still review them.

## Old Technician machine card removed (V1098) — 28 Dec 2026

- Technician machine page (`/tech?view=machines`): the old big card (white status box, blue / green / yellow buttons, thick yellow frame) is gone. It now shows the same standard machine card, with photo, as Admin, HOD and Customer.
- The reason of a Yellow / Red machine still shows on the card, under Condition.
- Check Up, Reports, Service Parts and Job Card open from View Details (Machine Details page).
- Activity Status moved to Machine Details → Details for the Technician; it is still saved at once for the Customer and BELM.
- Deleted three scripts used only by old Technician designs: `technician-machine-page-v651.js`, `technician-machine-page-v655.js`, `technician-report-row-v735.js`.

## BELM Main Dashboard: all live data, auto sync (V1097) — 28 Dec 2026

- Removed every sample number from the Admin Main Dashboard (248 customers, 612 machines, chart bars, alert counts, 2025 activity rows). Figures now show "…" until the live database answers.
- Workshop Activity chart is built from real Job Cards: Completed / In Progress / Pending per week (This Month), per day (This Week) or per month (This Quarter); the period box now works.
- Sync: refreshes every 30 seconds, when the page is opened again or the phone comes back to the app, and when the internet returns. Each card shows "Live · updated HH:MM", or "Offline · last update HH:MM" when the server cannot be reached.

## Re-upload machine photo on the Machine Details page (V1096) — 28 Dec 2026

- Machine Details → Edit now shows the current machine photo with a "Re-upload machine photo" button. The new photo is positioned (drag / zoom), shown as "New photo – saved when you press Save machine", and saved together with the machine changes after the Edit PIN. "Keep current photo" undoes it.

## Job Progress steps open their own report (V1095) — 28 Dec 2026

- On a Job Card, every finished step (Active Job Card, Diagnosis / Inspection, Diagnosis / Inspection Report, Maintenance, Test, Complete Maintenance, Pending) is a button with › that opens that step's report.
- The step report shows Job Card No., machine, customer, technician, issued date, the step text with who wrote it and when, and the reported problem. Buttons: back to the Job Card, Print / Save PDF, previous / next step, and — for completed Job Cards — Full Completed Maintenance Report.

## Full system check (V1094) — 27 Dec 2026

Checked: all JS/PHP syntax, inline scripts, every page and asset link, every frontend API call against the backend routes, the test suite, and a local copy of the portal (PostgreSQL + PHP) with 268 pages opened as Super Admin, Technician and Customer.

- HOD machine cards (Registered Machines / Customer Overview machine list) showed the machine name instead of the machine photo: the photo was put into a hidden copy of the card. Every picture on the card is now filled, also when the card is built after the photo arrives.
- Technical Report Centre → Spare usage report returned "Server error" when the Petty Cash table had no items column yet; the column is now added before the report reads it.
- Customer Finance: one icon had a broken drawing path (browser console error).
- Tests updated for the new file versions (223 of 223 pass).

## Edit Machine: Re-upload machine photo button (V1093) — 23 Dec 2026

- Edit Machine shows the current machine photo with a "Re-upload machine photo" button (Add Machine shows "Upload machine photo"). The new photo is positioned in the 16:10 frame, shown with "New photo – saved when you press Save machine", and "Keep current photo" undoes it.
- Fix: the Position machine photo window now opens on top of the Edit Machine window (it was hidden behind it).

## Machine photos fill their frame; position before upload (V1092) — 23 Dec 2026

- Choosing a machine photo (Add / Edit Machine, Customer portal Add Machine, Upload Photo on a card) opens "Position machine photo": a 16:10 frame like the machine cards. Drag to move, slider to zoom, or "Fit whole photo". The saved photo is exactly that frame.
- Machine cards, the Machines list and the Daily Checklist show machine photos filling the frame (no grey/white bands). Old photos are centred to fill.

## Report Unsafe Condition opens Report It (V1091) — 23 Dec 2026

- Daily Checklist → REPORT UNSAFE CONDITION now opens the "Report It" form (Machine Malfunctioning Report). It is pre-filled with the RED items, their notes and the Technician comment; edit and press Send report. The Workshop Manager gets the alert to create a Job Card.
- SAVE CHECKLIST still saves the checklist as before (a RED checklist still opens the Breakdown Case and Job Card).

## Daily Checklist never opens the sample page for a signed-in user (V1090) — 23 Dec 2026

- Opening Daily Checklist without a role in the link showed the sample checklist (Kalmar Reach Stacker, K0744, CHK-2026-0914), which saves nothing. Technicians now go to their assigned machines (or that machine's real checklist), Admin/HOD to the real checklist, Customers to their Workshop Checklists.

## Earlier fixes brought onto the latest version (V1089) — 23 Dec 2026

- HOD - WORKSHOP → Registered Machines shows every registered machine card from all customers (it was stuck on "Loading registered machine cards…").
- Job Card page: clear header (Customer, Assigned to, Priority, Issued) and a numbered Job Progress timeline. Cancelled / closed Job Cards are read-only.
- Job Card menu: BELM colours, numbered "Job Card Process" links (Create → Active → Pending → Completed → History) and a swipe row for other links; Create Job Card form shows the six workflow stages as a numbered line.
- Includes V1088 check-up display photo fix.

## Check-up display photo uploads again (V1088) — 23 Dec 2026

- Big phone-camera photos (48–108 MP, 12–30 MB) were read whole into memory before shrinking, so on many phones the display photo never loaded. Photos now open the light way and are shrunk to about 450 KB before saving.
- Customer Overview / HOD Check Up and Technician check-up no longer refuse photos above 12 MB (limit is now 40 MB before shrinking).
- Photos with no file type from some gallery apps are accepted; HEIC photos get a clear message.
- The display photo button lets you choose Camera or Gallery, so the photo is not lost if the phone reloads the page while the camera is open.
- Applies to: Daily Checklist (Technician/Admin), Customer Overview Check Up, Technician portal check-up, Customer check-up.

## Re-edit a saved checklist (V1087) — 21 Dec 2026

- Machine Report History: each report has a Re-edit button. It opens the checklist with the saved answers, notes and photo; saving updates the same report.
- Checklist Report History lists the newest report first and older ones below, by date.
- Rules unchanged: only the Technician who saved it, on the same day before 00:00 (a RED report stays editable). Changing a report to RED now opens the Breakdown Case and Job Card.

## Next service is written once and counted automatically (V1086) — 21 Dec 2026

- General Check: "Next service (Hrs)" and "Service type" (250/500/1000/2000) are written once per machine. Remaining hours follow the engine hours at every check-up; when the service is ticked as done, the next one is set by itself. This replaces the V1084 "Service hours" field.
- "Service tracking status" is selected from the calculation. Alerts, machine cards and Draft PI use the same next service.
- Admin Daily Checklist opens a real machine checklist that saves, instead of the sample page.

## Machine card details are live for Technicians (V1085) — 21 Dec 2026

- `/api/machine-live-status` returned nothing for machines of a Technician's assigned customer unless the machine was also assigned one by one, so cards showed "Not recorded".
- Cards show the registered machine type instead of "Unclassified equipment", the last hour meter reading with its date when there is no check-up today, and refresh every minute.

## Service hours and remaining hours on the Daily Checklist (V1084) — 21 Dec 2026

- General Check has Service hours and Type of service; the hours remaining to the next service are calculated from Engine Hours.
- A service is recorded at the hour meter where it was done, not at the current reading.
- "Upload display" text is readable.

## Back / reload no longer looks like a logout (V838) — 30 Sep 2026

- The sign-in page (and portal root `/`) now checks for a still-valid session, verifies it with the server and reopens Home Dashboard (Operators: their Operator screen). Browser Back, reload, the installed app's start page and old `/login` bookmarks no longer drop you on the sign-in form.
- Logout is explicit: every Logout control clears all session tokens and opens `/login?signed_out=1`, which always shows the form. Expired or rejected sessions are cleared and the form is shown.
- Loop guard: the sign-in page never auto-forwards twice within 15 seconds.

## Customer Overview machine list: stacked card / no scrolling (V837) — 30 Sep 2026

- Each machine in Customer Overview → Machines showed as two stacked cards (older 30px padded, range-tinted frame around the new summary card). The summary is now a single card.
- The machine list can always scroll: `vh` fallbacks added before `dvh`, the dialog scrolls itself if the card is ever taller than the window, and touch/trackpad panning is allowed.

## General Report opened the login page (V836) — 30 Sep 2026

- BELM Main Dashboard → **General Report** was rewritten by the shared My Reports navigation to `/general-report/`, which is the customer machine-report page. It found no customer session and redirected to `/login`. Super Admin's General Report now opens the BELM report centre `/reports-manager/?module=reports` (General Report — All Departments).
- If a BELM staff session reaches a customer-only report page, it is now sent to the BELM report centre instead of the login page.
- Customer dashboards no longer show two General Report links.

## Login details editing repair (V835) — 30 Sep 2026

**Staff / BELM side**
- Roles & System Users and Customer Overview login edits (email, role, status, Reset Login) can now be confirmed with the **Edit PIN or your own admin password**. Previously only the Edit PIN was offered, so a deployment without a configured PIN returned `409 Edit PIN is not configured` and no login details could be changed.
- Customer Overview **Save** no longer does nothing when the editor was opened from a link (`?action=edit`) or after a failed save — it now asks for confirmation at Save time. A deep-link action is handled once, so the editor no longer re-opens after saving.
- Email collisions with soft-deleted accounts (database UNIQUE) now return a clear 409 message instead of a server error.
- Roles list button renamed from "Change role" to "Edit login / role".

**Customer side**
- Customer Roles & Users page crashed on start-up (missing Logout button), so the user list, **Edit** buttons and **Save** never worked. Fixed.
- User Password Control was invisible (its old page anchor was removed) — it now appears under System users for the Customer Owner.
- User Password Control no longer asks for BELM's internal Edit PIN (customers never receive it); Owner password + reason is required and audited.
- Fixed a database error when changing a team user's password (`customer_users.updated_at` does not exist).
- Email changes for team users/technicians release old login lockouts immediately.

**Page freezes (Chrome "Page Unresponsive")**
- Customer Roles & Users and every page using the shared My Reports / My Profile navigation: observer loops made idempotent and coalesced to one pass per frame.
- Customer Workshop Portal (`/portal-cwm/`): two scripts fought over the role card in an endless loop — fixed.

**Other**
- Sign-in page no longer loads dashboard runtime scripts (navigation/theme/sidebar/report) when a stale session exists.
- Billing: QR-scan overlay moved before its script so the page's event bindings complete.
- Job Card dashboard: fixed `CANONICAL_LOGO is not defined`.
- New CI contract: `tests/login-detail-edit.test.js`.

## Workshop Manager loading performance — 28 Sep 2026

- Fixed the Registered Machines page freeze that could trigger Chrome `Page Unresponsive`.
- Added a singleton guard so `machine-display-v641.js` cannot initialize twice inside the embedded Customer Overview.
- Made machine-alert rendering idempotent and filtered self-generated MutationObserver changes, preventing the previous DOM feedback loop.
- Replaced one rotating-message timer per machine card with one shared low-frequency timer.
- Reduced iframe polling and observer work after machine cards finish loading.
- Added compact Technician Dispatch options so Create Job Card loads only active BELM technicians plus the selected machine/customer instead of the full machine/customer/Job Card datasets.
- Added 60-second modal option caching, request de-duplication, hover prefetch and an 8-second API timeout so the Technician selector responds quickly without blocking the page.
- Added cache-busting asset versions and CI guards for duplicate machine-display loading, MutationObserver regression and heavy dispatch requests.

## Production cleanup — 28 Sep 2026

- Fixed the `report-export-v816.js` syntax error that could stop Report PDF / CSV / Print tooling from loading.
- Normalized customer-mode, notification-test, workshop-material-request, checklist-report, customer-settings and customer-checkup calls to canonical `/api/...` routes.
- Added backward-compatible backend aliases for legacy underscore / `.php` API URLs.
- Removed unreferenced legacy frontend assets and superseded Technician / Customer dashboard scripts.
- Simplified Customer Workshop Manager so it loads the approved BELM Workshop Manager stylesheet directly instead of swapping styles at runtime.
- Extended CI validation to check dynamic JS/CSS references, reject known legacy nested API URLs, validate Render startup shell syntax and verify commercial master template checksums.
- Re-ran PHP syntax, JavaScript syntax, local/dynamic asset, API route, deployment shell and commercial template integrity checks successfully.

---

Historical repair/audit notes, consolidated from individual per-version files into one place.

## Main Dashboard reporting navigation update

- Removed `Checklist Monitoring` from the Workshop Manager sidebar.
- Added `General Analysis` to the BELM Main Dashboard sidebar.
- Added `General Analysis` to the Customer Main Dashboard sidebar and connected it to customer-owned analysis.
- Added `General Report` to the BELM Main Dashboard sidebar.
- Connected `General Report` to the consolidated all-departments report centre.
- Renamed the consolidated report-centre heading to `General Report — All Departments`.
- Connected the shared machine-photo component to BELM machine cards and Customer machine cards, using one synchronized photo record per machine.
- Audited every BELM and Customer role dashboard and connected Light/Dark selectors to one personal theme preference; missing selectors are added automatically.
- Removed the injected Customer Portal sidebar from Workshop Store and expanded its content to fit the full desktop/mobile display.
- Added customer-company identity branding across every Customer dashboard, including combined labels such as `J LTD PROCUREMENT` and `J LTD STORE KEEPER`.
- Added the combined customer company/role label inside the Customer sidebar, for example `J LTD MACHINE OPERATOR`.


---

# BELM Portal Repair Audit — V762

## Release goal
Audit and repair the supplied BELM Portal backup so the Customer side mirrors BELM operational functions using customer-owned data, while keeping these BELM-only exclusions:

- Bank Controller / BELM bank balances, deposits and withdrawals
- BELM Spare Parts selling and BELM private spare inventory

This release also preserves the existing service-provider / customer-self-managed permission model and existing business history.

## Major repairs completed

### 1. Customer role parity
Customer workspaces now have consistent role routing for:

- Customer Admin / Owner
- Workshop Manager
- Technician
- Operator
- Procurement
- Store Keeper
- Finance / Accounts

Legacy login, Portal V2, Customer Admin and role-navigation paths were aligned so the same role opens the same customer workspace.

### 2. Customer Finance parity
Customer Finance now has customer-owned workflows for:

- Invoice and Proforma (core Finance functions)
- Payments and receipt history
- Company expenses and receipt/proof storage
- Petty Cash
- VAT / Tax reporting
- Customer / Client register
- Supplier view
- Finance Audit Logs

Bank Controller remains excluded. Customer Finance records do not write to BELM bank-account tables.

### 3. Customer Procurement parity
Customer Procurement now supports:

- Procurement queue
- Pending Proforma tracking
- Purchase-order status
- Supplier register
- Supplier references and Proforma references
- Expected-delivery tracking
- Purchase records
- Customer Store issue option

It does not expose BELM inventory or BELM spare selling.

### 4. Customer Store parity
Customer Store now includes:

- Stock inventory
- Stock movement / audit view
- Tools Register
- Tool issue to customer technician
- Expected return and overdue tracking
- Tool return condition/history

### 5. Customer Operator parity
Added a customer-scoped Operator dashboard for:

- Assigned/customer machines
- Daily Check Up
- Fuel Usage
- Operation reporting
- Report history

### 6. Technician spare-request isolation
Customer-managed Technicians no longer route into BELM Spare Parts Manager while working a customer Job Card. Spare requirements remain in the Customer Job Card / Store / Procurement workflow.

BELM Technicians keep their normal BELM spare-request workflow.

### 7. Contracts & Service repair
The active BELM Contracts & Service page previously depended on obsolete `workshop_work_orders` tables that were not present in the schema.

V762 now:

- Adds `customer_contracts` as an additive protected table
- Uses Digital Job Cards / Breakdown Cases as the workshop workboard
- Shows active contracts, covered customer machines, renewal window and Job Cards over SLA
- Opens the canonical Job Card / Breakdown Workflow instead of creating a second work-order system

### 8. Checklist workflow cleanup
The old Customer Checklist Template Manager depended on non-existent customer template APIs and conflicted with the approved centralized template design.

V762 keeps template management under BELM System Settings. Customers choose a machine and run the active Check Up template; completed customer reports remain customer/machine scoped and historical reports are preserved.

### 9. Password Security route repair
`/api/customer-portal/password-security` now correctly dispatches to the existing protected Customer Password Security handler.

### 10. Legacy / duplicate cleanup
Removed or retired dead customer code that was not used by the live pages, including:

- Old Customer Workshop runtimes that referenced obsolete `/workshop/*` APIs
- Old Customer Checklist Template manager assets
- Dead Management Group API workflow; direct visits now explain the canonical active workflows

This reduces the chance of duplicate UI, conflicting runtime patches and dead buttons.

## Database safety

- V762 schema additions are additive.
- No production business-data reset was added.
- Existing migration guards remain in place.
- `customer_contracts`, customer Finance tables and customer supplier data are included in protected migration checks.
- Existing Job Cards, machines, invoices, payments, stock records and customer history are not intentionally deleted by this release.

## Static validation completed

- External JavaScript files checked: **135 — PASS**
- PHP files checked: **170 — PASS**
- Inline JavaScript blocks checked: **105 — PASS**
- Local UI file/route references checked: **917 — 0 unresolved**
- API top-level resources detected: **49 — 0 unresolved**
- Literal Customer Portal subroutes detected: **25 — 0 unresolved**
- Merge/conflict markers: **0**
- Old Customer mirror runtime references: **0**
- Obsolete work-order table references: **0**
- Dead Management Request API references: **0**
- Old Customer Checklist manager references: **0**
- Render startup shell syntax: **PASS**

## Deployment note
This repair was validated statically from the supplied ZIP. A live production PostgreSQL migration was **not** executed from this workspace. On Render, use the existing safe migration/startup process so the additive schema is applied to the connected database, then verify `/api/readiness` reports V762 schema ready.


---

# BELM Portal Repair Audit V763

**Release:** `navigation-role-communication-reports-v763`  
**Review scope:** Back navigation, communication between roles, role-based report arrangement, related routing regressions, and customer/BELM access separation.

## 1. Back Navigation Review

V763 introduces a shared context-aware navigation layer: `frontend/navigation-context-v763.js`.

### Result
- All **157/157 actual frontend document pages** load the V763 navigation context.
- Back buttons now resolve to the correct role/module parent instead of relying blindly on browser history.
- `returnTo` / `back` query context is honored first. This keeps report/detail pages returning to the Role Reports or Role Communication page that opened them.
- `module=` context is respected for BELM Workshop, Finance, Procurement, Store, Settings, Reports, Bank, Registration and related submodules.
- Technician report Back handling distinguishes:
  - BELM Technician
  - Customer Technician / Operator context
  - System Coordinator checked-report context
- Dashboard roots keep their designed Home/Role navigation unless an explicit `returnTo` was supplied.
- Browser-history Back that belongs to an internal dialog/modal is intentionally preserved (for example Customers Manager modal history) because it is not page navigation.

## 2. Role Communication

### New shared Role Communication Inbox
- UI: `frontend/role-communications/`
- API: `backend/api/role_communications.php`
- Tables:
  - `role_communications`
  - `role_communication_reads`
- Shared best-effort insert helper: `belm_role_communication_insert(...)`

### Access model
- BELM staff can communicate only with roles defined by the BELM recipient matrix.
- Customer users communicate inside their own company tenant and only with permitted BELM support roles.
- Customer tenant isolation is enforced by `customer_id` in the backend.
- Customer users cannot target **BELM Bank Controller**.
- Customer communication does not expose **BELM Spare Sales / BELM Inventory**.
- BELM-to-Customer messages require a selected customer and any linked machine must belong to that customer.

### Workflow communication added
Customer workflow examples:
- Operator machine handover -> Customer Workshop Manager
- Operator machine problem -> Customer Workshop Manager
- Service-provider escalation -> BELM Workshop Manager
- Spare approval required -> Customer Administration
- Approved spare -> Customer Store Keeper
- Store shortage -> Customer Procurement
- PI waiting -> Customer Accounts
- Parts ready -> Customer Workshop Manager / Store
- Technician Job Report -> responsible Workshop Manager

BELM internal spare workflow examples:
- Technician spare request -> BELM Store Keeper
- Store identifies spare -> BELM Finance / Accounts for Proforma
- Purchase required -> BELM Procurement
- Spare fulfilled / ready -> BELM Workshop Manager

The role inbox is an operational role-to-role channel. Existing official BELM <-> Customer company communication/history remains available as a separate company-facing record.

## 3. Role-Based Reports Arrangement

### New canonical report entry
- UI: `frontend/role-reports/`
- Customer mirrored dashboards convert their sidebar report entry to **My Reports**.
- BELM module sidebar exposes **My Role Reports**.
- Customer Workshop has explicit **My Reports** and **Communication** entries.
- Legacy report shortcut pages now redirect to the canonical role report index instead of maintaining duplicate report menus.

### Customer reports
- Customer Administration: company operations + customer finance/procurement/store reports.
- Workshop Manager: technical, Job Card, machine, procurement support and store support reports.
- Technician: assigned technical / machine / Job Card reports.
- Operator: daily operation, checkup, fuel and service-related reports.
- Procurement: requests, proforma, orders, delivery and procurement analysis.
- Store Keeper: customer inventory, audit, tools and shortage reports.
- Finance / Accounts: invoices, proforma, payments, expenses, petty cash, VAT and audit.

**Customer exclusions remain:** no BELM Bank Controller reports and no BELM Spare Sales / BELM Inventory reports.

### BELM reports
- Super Admin: consolidated management, workshop, customer, procurement, store, finance, bank and system audit.
- Workshop Manager: workshop, Job Cards, machines and technical performance.
- Technician: assigned machine report center and Job Cards.
- Procurement: purchases, suppliers, orders and deliveries.
- Store Keeper: stock, audit, shortages and tools.
- Registration & Sales: customer / registration / sales-related reports.
- Finance / Accounts: billing, payments, expenses and financial reports.
- Bank Controller: bank reports only.
- System Coordinator: system / role / activity reporting.

The existing detailed report pages are retained. V763 centralizes navigation to them instead of deleting report history or recreating duplicate reporting data.

## 4. Routing Regression Repairs

The frontend uses canonical hyphenated API URLs while several endpoint files use underscore filenames. Explicit front-controller mappings were added for:

- `/api/service-requests` -> `service_requests.php`
- `/api/spare-parts` -> `spare_parts.php`
- `/api/spare-parts/requests` -> `spare_part_requests.php`
- `/api/spare-recommendations` -> `spare_recommendations.php`
- `/api/proforma-invoices` -> `proforma_invoices.php`

Nested Service Request actions such as assign, status, activate-job-card, notes, hide/unhide and assignees are also mapped explicitly.

This removes deployment-dependent failures caused by hyphen/underscore filename differences.

## 5. Data / Migration Safety

- Migration release: `navigation-role-communication-reports-v763`
- Communication tables are additive (`CREATE TABLE IF NOT EXISTS`).
- New tables are included in migration protected-table checks.
- Readiness verifies Role Communication tables and required columns.
- No `DROP TABLE`, `TRUNCATE`, or top-level `DELETE FROM` was introduced in `schema.sql`.
- Existing report history, Job Cards, machine history, finance history, customer stock and other operational records are not intentionally deleted by this release.

## 6. Regression Validation

- PHP syntax: **171 / 171 PASS**
- JavaScript syntax: **138 / 138 PASS**
- Inline JavaScript: **110 / 110 PASS**
- Actual document pages with V763 navigation: **157 / 157**
- Frontend top-level API resources checked: **50**, unresolved: **0**
- Static UI href/src references checked: **1,268**, unresolved after valid Apache/SPA routes: **0**
- Role Report local destinations checked: **58**, unresolved: **0**
- Customer Bank report route exposed: **No**
- Customer BELM Spare Inventory report route exposed: **No**
- Customer-to-Bank Role Communication target exposed: **No**
- Git conflict markers: **0**
- Destructive schema statements (`DROP TABLE` / `TRUNCATE` / top-level `DELETE FROM`): **0**

## Deployment Note

Deploy the full V763 release so the frontend, API router and additive schema migration move together. The Role Communication UI expects the new communication tables; `/api/readiness` is updated so an incomplete schema deployment is visible instead of being reported as ready.


---

# BELM Portal V764 - Technician Customer Machine Flow

## Scope
Reduced unnecessary navigation steps before a Technician reaches an assigned Customer Machine card.

## Previous flow
Technician Dashboard -> Customer Machines -> Customer summary card -> View Machine -> Machine Card.

## V764 flow
Technician Dashboard -> Customer Machines -> Machine Card(s).

## Changes
- Customer Machines page now renders assigned Machine Card(s) immediately.
- Removed the extra `View Machine` reveal step and hidden machine panel.
- Removed the redundant `Back to Customer` step inside the same page.
- Customer identity/contact/communication summary remains visible above the machine cards.
- Portal V2 `Customer Machines` now opens the actual technician customer-machines page instead of the generic technician-tasks page.
- Portal V2 `Communication` now opens the technician communication page directly.
- `/tech` alternate customer-machine view allows clicking the machine summary card itself to open the full Machine Card.
- Existing Machine Card actions (Check Up, Job Card, Reports) are preserved.

## Validation
- PHP syntax: PASS (`customer-machines.php`)
- Inline JavaScript syntax: PASS
- `portal-v2/portal.js`: PASS
- `technician-customer-home-v659.js`: PASS
- No remaining hidden `customerMachinePanel` flow or `viewAssignedMachines` trigger in the Technician Customer Machines page.


---

# BELM Portal Repair Audit V765

## Technician Customer Code Gate

### Required field workflow
- BELM Technician > Customer Machines no longer reveals a customer name/list immediately.
- Technician must enter a `Customer Code` first.
- Backend verifies BOTH:
  1. the authenticated user is a Technician assigned to a customer; and
  2. the entered Customer Code belongs to that same assigned customer.
- A valid code from another customer's site is rejected.
- Customer-managed Technicians remain company-scoped and do not require the BELM field-site code.
- Temporary cross-customer assignments continue through `My Job Cards`; Customer Machines does not become a cross-site browser.

### Customer Code lifecycle
- Added additive PostgreSQL column: `customers.customer_code`.
- Existing customers receive a deterministic deployment backfill code.
- Newly created/approved customers receive a unique human-readable code (`CUS-...`).
- BELM Customers Manager displays the code on the customer card with a Copy action.
- Customer Code is not returned in Technician customer list/detail responses.
- Readiness now requires `customers.customer_code` before deployment is considered schema-ready.

### UX
New BELM Technician flow:

`Technician Dashboard -> Customer Machines -> Enter Customer Code -> Assignment verification -> Customer + Machine Cards`

No customer dropdown/list is shown before verification.

### Files changed
- `backend/schema.sql`
- `backend/config/helpers.php`
- `backend/api/customers.php`
- `backend/api/applications.php`
- `backend/api/checklist_reports.php`
- `backend/index.php`
- `frontend/customers-manager/manager.js`
- `frontend/customers-manager/manager.css`
- `frontend/concept-dashboards/02-technician/customer-machines.php`

### Validation
- All 171 PHP files passed PHP syntax lint before packaging.
- Changed frontend JS passed Node syntax validation.
- Technician Customer Machines inline JavaScript passed syntax validation.
- New REST route `/api/checklist-reports/technician-customer-access` is mapped.
- Merge/conflict markers: 0.
- Technician-facing customer SQL excludes `customer_code`.

## Data safety
The migration is additive. No customer, machine, Job Card, report, financial, stock, or communication history is deleted or truncated.


---

# BELM Portal System Audit & Cleanup V766

## Scope
Full-system QA pass over the V765 codebase focused on:
- BELM and Customer role boundaries
- operational handoffs / role-to-role communication
- role-based reports
- navigation and canonical entry points
- stale labels / terminology conflicts
- fake/static dashboard values that could be mistaken for live data
- dead action links
- Bank Controller and Spare Sales boundaries
- syntax and route integrity

## Role and permission corrections
- Kept Bank Controller as a protected BELM-only control role.
- Finance / Accounts no longer calls Bank API or shows Bank Accounts / Bank Deposit unless the signed-in user is Super Admin or Bank Controller.
- Customer-side Bank Controller remains unavailable.
- Customer-side BELM Spare Sales / BELM inventory remains unavailable.
- Legacy `Engineer` compatibility is retained internally, but visible wording is normalized to Workshop Manager / Technical Department where it could confuse users.
- Visible `Bank Manager` labels were normalized to `Bank Controller`.

## Work communication chain
Role Communication remains tenant-scoped and now follows the operational chain more closely:
- Technician -> Workshop Manager / Store Keeper
- Store Keeper -> Procurement when stock is unavailable
- Procurement -> Finance / Accounts where payment or proforma action is needed
- Parts ready -> Workshop / Technician
- Operator -> Workshop / assigned technical chain
- Customer messages remain customer-company scoped
- Bank Controller is not exposed to customer communication recipients

Direct Technician -> Procurement role messaging was removed from the default matrix so shortage escalation is owned by Store, matching the workshop process.

## Communication entry points
- Workshop Manager `Communication` now opens `/role-communications/` instead of Customer Overview.
- Portal V2 Workshop Manager communication opens the same shared Role Communication Inbox.
- Existing customer-specific communication history remains available through customer records when needed.

## Role Reports cleanup
- Workshop Manager `Reports & Analysis` entry now opens `/role-reports/`.
- Technician `My Reports` entry now opens `/role-reports/` instead of only the checked-report shortcut.
- Role Reports remains role-filtered; Customer reports do not expose BELM Bank or BELM Spare Sales.

## Workshop Manager dashboard cleanup
- Quick Action wording normalized to `Technician Dispatch`.
- Removed misleading hard-coded initial operational counts; cards start at 0 until live API sync.
- Removed hard-coded date/time placeholder.
- Removed fake tool availability percentages.
- Notification badge now reflects live attention counts from overdue Job Cards, waiting spares and service-due alerts.
- Workshop Status text now reflects live workflow synchronization / attention state.
- Communication and Reports links use the canonical shared modules.

## Registration & Sales bug fixes
The live customer table contained visible actions that were dead `href="#"` links.
They now deep-link into Customers Manager:
- View -> selected customer machines
- Edit -> selected customer edit dialog
- Reset Access -> selected customer login reset flow
- Manage -> selected customer management dialog

Customers Manager now understands the `customer` + `action` deep-link parameters required by those buttons.

## Procurement cleanup
The old supplied Procurement concept dashboard contains static/demo table actions and is not safe as the live operational landing page.
Production role entry now uses the canonical live Procurement workspace:
`/workshop-management-home/?role=procurement`
The concept page remains available only for local/preview visual reference.

## Text cleanup
Normalized user-facing wording including:
- Bank Manager -> Bank Controller
- Engineering -> Technical Department where operational copy was stale
- Engineers -> Workshop Managers in the technical workspace copy
- Open Job Card quick action -> Technician Dispatch where assignment is the intended action

## Validation
- PHP syntax: 80 files PASS
- Frontend JavaScript syntax: 138 files PASS
- Inline JavaScript: 111 scripts PASS
- API top-level route coverage: 50 used segments, 0 missing handlers
- Merge/conflict markers: 0
- Existing V765 Customer Code + Technician assignment gate retained
- No destructive database cleanup added

## Data safety
No DROP/TRUNCATE/business-history deletion was added. Existing customers, machines, Job Cards, reports, finance records, stock history and communications remain intact.


---

# BELM Portal Repair Audit V767

Date: 2026-09-15

## Safety alert priority

V767 standardizes the machine alert precedence across Customer, Operator and Technician views:

- RED overrides YELLOW.
- YELLOW overrides GREEN.
- GREEN is used only when there is no active RED or YELLOW source.
- UNKNOWN is the lowest priority.

Equivalent rule: `RED > YELLOW > GREEN > UNKNOWN`.

Examples:

- Machine condition RED + service YELLOW = RED.
- Machine condition YELLOW + service RED = RED.
- Machine condition GREEN + service YELLOW = YELLOW.
- GROUNDED activity forces overall RED alert priority.

## Files updated

- `frontend/operator/operator.js`
  - Operator machine-card shell now uses the highest active alert source across condition, service and GROUNDED activity.
- `frontend/technician-dashboard-v658.js`
  - Technician machine-card shell and Check Up warning indicator now use the highest active alert source.
- `frontend/machine-alert-zone-v612.css`
  - Added explicit RED dominance where legacy RED/YELLOW classes coexist.
- `frontend/technician-machine-page-v655.js`
  - Added explicit RED variable precedence for mixed legacy status/range classes.
- Cache-busting references updated for the affected runtime/CSS files.

## Validation

- Changed JavaScript files: `node --check` PASS.
- Alert CSS brace balance PASS.
- Release ZIP integrity verified.

No business records, customers, machines, Job Cards, finance records or report history were deleted by this change.
